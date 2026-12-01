import { openModal } from "@kolirt/vue-modal";
import { defineStore } from "pinia";
import { computed, ref, shallowRef, watch } from "vue";
import { createParty, endParty, getAccessToken, type PartyChatMessage, type PartySnapshot, type SocialItem } from "../api";
import PartyVisibilityModal from "../components/party/PartyVisibilityModal.vue";
import { notify } from "../composables/notify";
import { expectedPosition, type PartyState } from "../composables/partyClock";
import { useAudioPlayer, type PartyAudioCommand, type QueueTrack } from "../composables/useAudioPlayer";
import { i18n } from "../i18n";
import { buildApiWebSocketUrl } from "../platform/serverConnection";
import { randomUuid } from "../utils/randomUuid";
import { usePaymentsStore } from "./payments";
import { registerSessionReset } from "./pinia";
import { useProfileStore } from "./profile";
import { useVideoOverlayStore } from "./videoOverlay";

export type PartyStatus = "idle" | "connecting" | "live" | "reconnecting";

export interface PartyCallSignal {
	callId: string;
	from: string;
	to?: string;
	payload: string;
}

const STORAGE_KEY = "flixer.party";
const CLOSE_UNAUTHORIZED = 4401;
const CLOCK_SYNC_MS = 5_000;
const MAX_BACKOFF_MS = 15_000;
const MAX_CHAT_KEPT = 200;

function t(key: string, values?: Record<string, unknown>): string {
	return i18n.global.t(key, values ?? {}) as string;
}

function toQueueTrack(item: SocialItem): QueueTrack {
	return {
		id: item.id,
		title: item.title,
		artist: item.subtitle,
		artistId: null,
		album: null,
		albumId: null,
		art: item.imageIndex === null ? null : { itemId: item.imageItemId, index: item.imageIndex, version: item.imageUpdatedAt },
	};
}

/** Shared watch/listen party state, synchronized clock, and party chat. */
export const usePartyStore = defineStore("party", () => {
	const audio = useAudioPlayer();
	const paymentsStore = usePaymentsStore();
	const videoOverlayStore = useVideoOverlayStore();
	const profileStore = useProfileStore();

	const party = shallowRef<PartySnapshot | null>(null);
	const latest = shallowRef<PartyState | null>(null);
	const status = ref<PartyStatus>("idle");
	const messages = shallowRef<PartyChatMessage[]>([]);
	const chatOpen = ref(false);
	const unread = ref(0);

	const partyLocked = computed(() => paymentsStore.active && paymentsStore.lockOf(party.value?.item.id)?.locked === true);
	const isHost = computed(() => !!party.value && !!profileStore.profile && party.value.host.id === profileStore.profile.id);
	const isGuest = computed(() => !!party.value && !isHost.value);

	let socket: WebSocket | null = null;
	let wantedId: string | null = null;
	let retryTimer: ReturnType<typeof setTimeout> | undefined;
	let attempts = 0;
	let clockSyncTimer: ReturnType<typeof setInterval> | undefined;
	let clockOffset = 0;
	let bestClockRtt = Number.POSITIVE_INFINITY;
	let nextPingId = 0;
	const pendingPings = new Map<string, { wallTime: number; monotonicTime: number }>();
	// The guest only reopens the player when the host moves to something new, so closing it is respected.
	let appliedItemId: string | null = null;
	let applyingAudioItemId: string | null = null;
	const callHandlers = new Set<(signal: PartyCallSignal) => void>();

	function onCallSignal(handler: (signal: PartyCallSignal) => void): () => void {
		callHandlers.add(handler);
		return () => callHandlers.delete(handler);
	}

	function sendCallSignal(callId: string, payload: string, to?: string): boolean {
		if (socket?.readyState !== WebSocket.OPEN) return false;
		socket.send(JSON.stringify({ type: "call-signal", callId, payload, ...(to ? { to } : {}) }));
		return true;
	}

	function send(message: unknown) {
		if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
	}

	function reset() {
		wantedId = null;
		clearTimeout(retryTimer);
		clearInterval(clockSyncTimer);
		clockSyncTimer = undefined;
		pendingPings.clear();
		retryTimer = undefined;
		const ws = socket;
		socket = null;
		ws?.close();
		party.value = null;
		latest.value = null;
		messages.value = [];
		unread.value = 0;
		chatOpen.value = false;
		status.value = "idle";
		appliedItemId = null;
		applyingAudioItemId = null;
		audio.correctPartyDrift(audio.currentTime.value);
		attempts = 0;
		if (typeof sessionStorage !== "undefined") {
			sessionStorage.removeItem(STORAGE_KEY);
		}
	}

	function applyVideo(state: PartyState) {
		const { item } = state.party;
		if (audio.queue.value.length > 0) audio.stop();
		if (appliedItemId === item.id) return;
		appliedItemId = item.id;
		videoOverlayStore.play({
			id: item.id,
			title: item.subtitle ? `${item.title} · ${item.subtitle}` : item.title,
			startAt: expectedPosition(state),
			autoplay: state.party.playing,
		});
	}

	function applyAudio(state: PartyState) {
		const { item, playing } = state.party;
		if (videoOverlayStore.playing) videoOverlayStore.close();
		if (audio.current.value?.id !== item.id) {
			if (applyingAudioItemId === item.id) return;
			appliedItemId = item.id;
			applyingAudioItemId = item.id;
			void audio
				.applyPartyPlayback(toQueueTrack(item), expectedPosition(state), playing)
				.catch((error: unknown) => notify.error(error instanceof Error ? error.message : t("party.joinFailed")))
				.finally(() => {
					if (applyingAudioItemId === item.id) applyingAudioItemId = null;
				});
			return;
		}
		appliedItemId = item.id;
		if (audio.isLoading.value) return;
		audio.correctPartyDrift(expectedPosition(state));
		if (playing !== audio.isPlaying.value) {
			void audio.applyPartyPlayback(toQueueTrack(item), expectedPosition(state), playing).catch((error: unknown) => notify.error(error instanceof Error ? error.message : t("party.joinFailed")));
		}
	}

	function applyState() {
		const state = latest.value;
		if (!state || !party.value) return;
		// Viewers without access stay in the party for chat instead of opening a player that would fail.
		if (!isHost.value && partyLocked.value) return;
		if (state.party.kind === "video") applyVideo(state);
		else applyAudio(state);
	}

	function handleEnded() {
		if (!wantedId) return;
		const wasHost = isHost.value;
		const kind = party.value?.kind;
		reset();
		if (wasHost) return;
		// Guests only watch or listen because of the party, so ending it takes them out of the player.
		if (kind === "video") videoOverlayStore.close();
		else if (kind === "music") audio.stop();
		notify.info(t("party.ended"));
	}

	function sendTimePing() {
		if (socket?.readyState !== WebSocket.OPEN) return;
		const requestId = `${++nextPingId}`;
		const wallTime = Date.now();
		pendingPings.set(requestId, { wallTime, monotonicTime: performance.now() });
		send({ type: "time-ping", requestId });
	}

	function receiveChat(message: PartyChatMessage) {
		if (messages.value.some((existing) => existing.id === message.id)) return;
		messages.value = [...messages.value, message].slice(-MAX_CHAT_KEPT);
		if (!chatOpen.value && message.from.id !== profileStore.profile?.id) unread.value++;
	}

	function connect(onFirstState?: (snapshot: PartySnapshot) => void, onFailure?: (message: string) => void) {
		const token = getAccessToken();
		if (!token || !wantedId) {
			onFailure?.(t("party.signIn"));
			return;
		}
		const ws = new WebSocket(buildApiWebSocketUrl("/party"));
		socket = ws;
		pendingPings.clear();
		bestClockRtt = Number.POSITIVE_INFINITY;
		let settled = !onFirstState;
		const fail = (message: string) => {
			if (settled) return;
			settled = true;
			onFailure?.(message);
		};

		ws.onopen = () => {
			if (socket === ws) ws.send(JSON.stringify({ type: "auth", token }));
		};
		ws.onmessage = (event) => {
			if (socket !== ws) return;
			let message: {
				type?: string;
				party?: PartySnapshot;
				message?: PartyChatMessage | string;
				messages?: PartyChatMessage[];
				serverTime?: number;
				serverReceivedAt?: number;
				serverSentAt?: number;
				requestId?: string;
				status?: number;
				callId?: string;
				from?: string;
				to?: string;
				payload?: string;
			};
			try {
				message = JSON.parse(String(event.data));
			} catch {
				return;
			}
			if (message.type === "ready") {
				ws.send(JSON.stringify({ type: "join", partyId: wantedId }));
				sendTimePing();
			} else if (message.type === "state" && message.party && typeof message.serverTime === "number") {
				if (party.value?.id === message.party.id && message.party.version < party.value.version) return;
				status.value = "live";
				attempts = 0;
				party.value = message.party;
				if (!Number.isFinite(bestClockRtt)) clockOffset = message.serverTime - Date.now();
				latest.value = {
					party: message.party,
					offset: clockOffset,
					serverTimeAtReceipt: Date.now() + clockOffset,
					localMonotonicAtReceipt: performance.now(),
				};
				if (wantedId && typeof sessionStorage !== "undefined") sessionStorage.setItem(STORAGE_KEY, wantedId);
				applyState();
				if (!settled) {
					settled = true;
					onFirstState?.(message.party);
				}
			} else if (message.type === "chat-history" && Array.isArray(message.messages)) {
				messages.value = message.messages;
			} else if (message.type === "chat" && typeof message.message === "object") {
				receiveChat(message.message);
			} else if (message.type === "time-pong" && typeof message.requestId === "string" && typeof message.serverReceivedAt === "number" && typeof message.serverSentAt === "number") {
				const sample = pendingPings.get(message.requestId);
				pendingPings.delete(message.requestId);
				if (!sample) return;
				const rtt = performance.now() - sample.monotonicTime;
				if (rtt < bestClockRtt) {
					bestClockRtt = rtt;
					const serverMidpoint = (message.serverReceivedAt + message.serverSentAt) / 2;
					const localMidpoint = sample.wallTime + rtt / 2;
					clockOffset = serverMidpoint - localMidpoint;
					if (latest.value) {
						latest.value = {
							...latest.value,
							offset: clockOffset,
							serverTimeAtReceipt: Date.now() + clockOffset,
							localMonotonicAtReceipt: performance.now(),
						};
						applyState();
					}
				}
			} else if (message.type === "call-signal" && typeof message.callId === "string" && typeof message.from === "string" && typeof message.payload === "string") {
				const signal = { callId: message.callId, from: message.from, to: message.to, payload: message.payload };
				for (const handler of callHandlers) handler(signal);
			} else if (message.type === "ended") {
				handleEnded();
			} else if (message.type === "error") {
				if (!settled) {
					fail(typeof message.message === "string" ? message.message : t("party.joinFailed"));
					reset();
				} else if (message.status === 404) {
					handleEnded();
				} else if (message.status === 429 && typeof message.message === "string") {
					notify.error(message.message);
				}
				if (latest.value) applyState();
			}
		};
		ws.onclose = (event) => {
			if (socket !== ws) return;
			socket = null;
			if (!wantedId) return;
			if (event.code === CLOSE_UNAUTHORIZED || !settled) {
				fail(t("party.joinFailed"));
				reset();
				return;
			}
			status.value = "reconnecting";
			retryTimer = setTimeout(() => connect(), Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempts++));
		};
	}

	function open(id: string): Promise<PartySnapshot> {
		if (wantedId) reset();
		wantedId = id;
		status.value = "connecting";
		return new Promise((resolve, reject) => connect(resolve, (message) => reject(new Error(message))));
	}

	function sendChat(text: string) {
		const trimmed = text.trim();
		if (trimmed) send({ type: "chat", text: trimmed });
	}

	function setChatOpen(openState: boolean) {
		chatOpen.value = openState;
		if (openState) unread.value = 0;
	}

	function sendCommand(action: PartyAudioCommand["action"], values: { itemId?: string; position?: number } = {}): boolean {
		if (!isHost.value) return false;
		if (socket?.readyState !== WebSocket.OPEN) {
			notify.info(t("party.reconnecting"));
			return false;
		}
		send({ type: "command", commandId: randomUuid(), action, ...values });
		return true;
	}

	let pendingSeekTimer: ReturnType<typeof setTimeout> | null = null;
	let pendingSeek: { position: number; itemId: string } | null = null;
	let lastSeekSentAt = 0;

	function flushPendingSeek() {
		if (pendingSeekTimer) {
			clearTimeout(pendingSeekTimer);
			pendingSeekTimer = null;
		}
		if (pendingSeek) {
			const { position, itemId } = pendingSeek;
			pendingSeek = null;
			lastSeekSentAt = Date.now();
			sendCommand("seek", { itemId, position });
		}
	}

	function sendVideoCommand(state: { action: "play" | "pause" | "seek"; position: number }, itemId: string): boolean {
		if (state.action === "seek") {
			const now = Date.now();
			if (now - lastSeekSentAt >= 250 && !pendingSeekTimer) {
				lastSeekSentAt = now;
				return sendCommand("seek", { itemId, position: state.position });
			}
			pendingSeek = { position: state.position, itemId };
			if (!pendingSeekTimer) {
				pendingSeekTimer = setTimeout(flushPendingSeek, Math.max(50, 250 - (now - lastSeekSentAt)));
			}
			return true;
		}
		flushPendingSeek();
		return sendCommand(state.action, { itemId });
	}

	async function leave() {
		const current = party.value;
		const hosting = isHost.value;
		if (!hosting) send({ type: "leave" });
		reset();
		if (current && hosting) {
			await endParty(current.id).catch((error: unknown) => {
				notify.error(error instanceof Error ? error.message : t("party.joinFailed"));
			});
		}
	}

	async function start(itemId: string): Promise<PartySnapshot | null> {
		const visibility = await openModal<PartySnapshot["visibility"]>(PartyVisibilityModal).catch(() => null);
		if (!visibility) return null;
		await profileStore.load();
		if (wantedId) await leave();
		const activeTrack = audio.current.value?.id === itemId ? audio.current.value : null;
		const initialMusic = activeTrack ? { position: audio.currentTime.value, playing: audio.isPlaying.value } : null;
		const created = await createParty(itemId, visibility);
		const joined = await open(created.id);
		if (created.kind === "music" && activeTrack && initialMusic) {
			sendCommand("seek", { itemId: activeTrack.id, position: initialMusic.position });
			if (initialMusic.playing) sendCommand("play", { itemId: activeTrack.id });
		}
		return joined;
	}

	async function join(id: string): Promise<PartySnapshot> {
		await profileStore.load();
		if (party.value?.id === id) return party.value;
		if (wantedId) await leave();
		const joined = await open(id);
		if (paymentsStore.lockOf(joined.item.id)?.locked) setChatOpen(true);
		return joined;
	}

	async function unlockItem(): Promise<boolean> {
		const item = party.value?.item;
		if (!item) return false;
		const unlocked = await paymentsStore.openOffers(item.id, item.title);
		if (unlocked) {
			appliedItemId = null;
			applyingAudioItemId = null;
			if (party.value?.kind === "music") audio.stop();
			applyState();
		}
		return unlocked;
	}

	async function resume() {
		if (typeof sessionStorage === "undefined") return;
		const id = sessionStorage.getItem(STORAGE_KEY);
		if (!id || wantedId) return;
		await profileStore.load();
		await open(id).catch(() => undefined);
	}

	function reconnect() {
		if (!wantedId) {
			void resume();
			return;
		}
		clearTimeout(retryTimer);
		retryTimer = undefined;
		const previousSocket = socket;
		socket = null;
		previousSocket?.close();
		status.value = "reconnecting";
		connect();
	}

	function inviteLink(id = party.value?.id): string {
		return `${location.origin}/party/${id ?? ""}`;
	}

	// Guests can join a party for something they have not paid for; they stay in the party and chat, but the player stays closed until they unlock it.
	watch(
		() => party.value?.item.id,
		(id) => {
			if (id) paymentsStore.requestLock(id);
		},
		{ immediate: true },
	);
	watch(partyLocked, (locked) => {
		if (!locked || isHost.value) return;
		if (party.value?.kind === "video") videoOverlayStore.close();
		else audio.stop();
		setChatOpen(true);
	});

	audio.setPartyControlHandler((command: PartyAudioCommand) => {
		if (party.value?.kind !== "music") return false;
		if (!isHost.value) {
			const state = latest.value;
			if (state?.party.kind === "music") {
				void audio.applyPartyPlayback(toQueueTrack(state.party.item), expectedPosition(state), state.party.playing).catch((error: unknown) => notify.error(error instanceof Error ? error.message : t("party.joinFailed")));
			}
			return true;
		}
		sendCommand(command.action, {
			...(command.action === "change-item" ? { itemId: command.itemId } : {}),
			...(command.action === "seek" ? { position: command.position } : {}),
		});
		return true;
	});

	watch(
		() => party.value?.kind === "music",
		(active) => audio.setMusicPartyActive(active),
		{ immediate: true },
	);
	watch([audio.isLoading, audio.duration], applyState);
	watch(
		() => party.value?.id,
		(id) => {
			clearInterval(clockSyncTimer);
			pendingPings.clear();
			bestClockRtt = Number.POSITIVE_INFINITY;
			if (!id) {
				clockSyncTimer = undefined;
				return;
			}
			sendTimePing();
			clockSyncTimer = setInterval(sendTimePing, CLOCK_SYNC_MS);
		},
	);
	watch(
		() => audio.current.value,
		(track, previous) => {
			if (track || !previous || !isHost.value || party.value?.kind !== "music") return;
			void leave();
		},
	);

	registerSessionReset(reset);

	return {
		party,
		latest,
		status,
		messages,
		chatOpen,
		unread,
		isHost,
		isGuest,
		partyLocked,
		sendChat,
		setChatOpen,
		unlockItem,
		start,
		join,
		leave,
		resume,
		reconnect,
		sendVideoCommand,
		inviteLink,
		onCallSignal,
		sendCallSignal,
		reset,
	};
});
