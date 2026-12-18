import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { buildAudioBitrateUrl, buildHlsUrl, fetchHomeImage, getAccessToken, getItemPlaybackInfo, getPreferences, getStreamInfo, getTrackLyrics, reportListening, saveWatchProgress, updatePreferences } from "../api";
import { addMusicQueueItems, buildKaraokeChunkUrl, buildKaraokeStemUrl, getMusicQueue, getMusicRadio, prepareKaraoke, removeMusicQueueEntry, reorderMusicQueue, replaceMusicQueue, saveMusicQueueAsPlaylist, updateMusicQueueState, type AudioAnalysis, type KaraokeStatusResponse, type MusicRadioParams } from "../api/music";
import { buildApiWebSocketUrl } from "../platform/serverConnection";
import type { createShakaPlayer } from "../components/player/adaptivePlayback";
import { WebhookPlaybackTracker } from "../components/player/webhookPlaybackTracker";
import { computeNormalizationGain, createDualDeckAudioGraph, DEFAULT_MUSIC_SETTINGS, type EqBandGains, type MusicAudioSettings } from "../composables/audioEngine";
import { parseLrc, type ParsedLyrics } from "../composables/lrc";
import { trackNativeArtworkWrite } from "../composables/nativeImageCache";
import { catchError } from "../utils/catchError";
import { useOfflineAudioStore } from "./offlineAudio";
import { useOfflineDownloadsStore } from "./offlineDownloads";
import { usePaymentsStore } from "./payments";
import { registerSessionReset } from "./pinia";

export interface QueueTrack {
	entryId?: string;
	id: string;
	title: string;
	artist: string | null;
	artistId: string | null;
	album: string | null;
	albumId: string | null;
	durationSeconds?: number | null;
	/** Artwork of the album (or track) as an item id and image index. */
	art: { itemId: string; index: number; version?: string } | null;
	sourceContext?: string | null;
	isAudiobook?: boolean;
}

export type RepeatMode = "off" | "all" | "one";
export type PartyAudioCommand = { action: "play" | "pause" } | { action: "seek"; position: number } | { action: "change-item"; itemId: string };
export type RemoteAudioCommand = { action: "play" | "pause" } | { action: "seek"; position: number } | { action: "volume"; volume: number; muted: boolean };
export type SleepTimerTarget = number | "end_of_track" | null;

export const AUDIO_BITRATES = [128, 160, 192, 224, 256, 320] as const;
/** Quality 0 plays the original file when this browser can decode it, and falls back to a 320k MP3 otherwise. */
export const ORIGINAL_AUDIO_QUALITY = 0;
const FALLBACK_AUDIO_BITRATE = 320;
const AUDIO_BITRATE_KEY = "flixer.audioBitrate";
const LEGACY_NATIVE_AUDIO_BITRATE_KEY = "flixer.nativeAudioBitrate";
const MUSIC_SETTINGS_KEY = "flixer.musicSettings";
const KARAOKE_VOCAL_VOLUME_KEY = "flixer.karaokeVocalVolume";
type AudioBitrate = (typeof AUDIO_BITRATES)[number];
type AudioQuality = AudioBitrate | typeof ORIGINAL_AUDIO_QUALITY;

const BROWSER_AUDIO_CODECS: Record<string, string> = {
	mp3: "mp3",
	aac: "mp4a.40.2",
	alac: "alac",
	opus: "opus",
	vorbis: "vorbis",
};
const SELF_DESCRIBING_TYPES = new Set(["audio/mpeg", "audio/flac", "audio/wav", "audio/aac", "audio/aiff"]);

function isAudioQuality(value: number): value is AudioQuality {
	return value === ORIGINAL_AUDIO_QUALITY || AUDIO_BITRATES.some((bitrate) => bitrate === value);
}

function loadStoredMusicSettings(): MusicAudioSettings {
	try {
		const raw = localStorage.getItem(MUSIC_SETTINGS_KEY);
		if (!raw) return { ...DEFAULT_MUSIC_SETTINGS };
		const parsed = JSON.parse(raw) as Partial<MusicAudioSettings>;
		return {
			...DEFAULT_MUSIC_SETTINGS,
			...parsed,
			eqBands: Array.isArray(parsed.eqBands) && parsed.eqBands.length === 10 ? (parsed.eqBands as EqBandGains) : [...DEFAULT_MUSIC_SETTINGS.eqBands],
		};
	} catch {
		return { ...DEFAULT_MUSIC_SETTINGS };
	}
}

function readInitialAudioBitrate(): AudioQuality {
	try {
		const stored = localStorage.getItem(AUDIO_BITRATE_KEY) ?? localStorage.getItem(LEGACY_NATIVE_AUDIO_BITRATE_KEY);
		return stored !== null && isAudioQuality(Number(stored)) ? (Number(stored) as AudioQuality) : ORIGINAL_AUDIO_QUALITY;
	} catch {
		return ORIGINAL_AUDIO_QUALITY;
	}
}

function readInitialVolume(): number {
	try {
		return Number(localStorage.getItem("flixer.volume") ?? 1);
	} catch {
		return 1;
	}
}

function readInitialVocalVolume(): number {
	try {
		const raw = localStorage.getItem(KARAOKE_VOCAL_VOLUME_KEY);
		if (raw === null) return 0.15;
		const num = Number(raw);
		return Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : 0.15;
	} catch {
		return 0.15;
	}
}

function canPlayHlsAudio(): boolean {
	if (typeof window === "undefined") return false;
	return typeof MediaSource !== "undefined" || typeof (window as unknown as { ManagedMediaSource?: unknown }).ManagedMediaSource !== "undefined";
}

async function cacheNativeNavigationArtwork(track: QueueTrack): Promise<string | undefined> {
	if (!track.art) return undefined;
	const token = getAccessToken();
	const { itemId, index, version } = track.art;
	const path = `flixer-art-${encodeURIComponent(itemId)}-${index}-${encodeURIComponent(version ?? "current")}.jpg`;
	const blob = await fetchHomeImage(itemId, index, 512, version);
	const base64 = await new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result !== "string") {
				reject(new Error("Could not encode album artwork"));
				return;
			}
			resolve(reader.result.slice(reader.result.indexOf(",") + 1));
		};
		reader.onerror = () => reject(reader.error ?? new Error("Could not read album artwork"));
		reader.readAsDataURL(blob);
	});
	await Filesystem.writeFile({ path, data: base64, directory: Directory.Cache });
	if (getAccessToken() !== token) {
		await Filesystem.deleteFile({ path, directory: Directory.Cache });
		throw new DOMException("Artwork session changed", "AbortError");
	}
	const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache });
	return uri;
}

interface PreparedStream {
	streamUrl: string;
	audioAnalysis?: AudioAnalysis;
}

type MediaSessionAction = Parameters<MediaSession["setActionHandler"]>[0];

/** Shared dual-deck audio player, queue, EQ/normalization, lyrics, and sleep timer state. */
export const useAudioPlayerStore = defineStore("audioPlayer", () => {
	const offlineAudioStore = useOfflineAudioStore();
	const offlineDownloadsStore = useOfflineDownloadsStore();
	const paymentsStore = usePaymentsStore();

	const graph = createDualDeckAudioGraph();

	const queue = ref<QueueTrack[]>([]);
	const order = ref<number[]>([]);
	const position = ref(-1);
	const isPlaying = ref(false);
	const isLoading = ref(false);
	const currentTime = ref(0);
	const duration = ref(0);
	const audioEngine = ref<"web" | "webaudio" | null>(null);
	const activeDeck = ref<"A" | "B">("A");
	const audioBitrate = ref<AudioQuality>(readInitialAudioBitrate());
	const nativeNavigationArtworkUri = ref<string | null>(null);
	const volume = ref(readInitialVolume());
	const playbackRate = ref(1);
	const shuffle = ref(false);
	const repeat = ref<RepeatMode>("off");
	const error = ref("");
	const lyrics = ref<ParsedLyrics | null>(null);
	const lyricsLoading = ref(false);
	const lyricsOpen = ref(false);
	const musicSettings = ref<MusicAudioSettings>(loadStoredMusicSettings());
	const karaokeEnabled = ref<boolean>(false);
	const karaokeState = ref<"idle" | "preparing" | "ready" | "error">("idle");
	const karaokeProgress = ref(0);
	const karaokeError = ref<string | null>(null);
	const vocalVolume = ref<number>(readInitialVocalVolume());
	let karaokeGeneration = 0;
	let karaokeSocket: WebSocket | null = null;
	const sleepTimerMode = ref<"minutes" | "end_of_track" | null>(null);
	const sleepTimerRemaining = ref<number | null>(null);

	let loadToken = 0;
	let seekTimer: ReturnType<typeof setTimeout> | undefined;
	let queueSyncTimer: ReturnType<typeof setTimeout> | undefined;
	let stateSyncTimer: ReturnType<typeof setTimeout> | undefined;
	let sleepInterval: ReturnType<typeof setInterval> | undefined;
	let streamOffset = 0;
	let streamBase = "";
	let knownDuration = 0;
	let directPlay = false;
	let hlsPlay = false;
	let offlineRevoke: (() => void) | undefined;
	let currentAnalysis: AudioAnalysis | undefined;
	let hlsPlayer: ReturnType<typeof createShakaPlayer> | null = null;
	let adaptiveAudioDestroy: Promise<void> = Promise.resolve();
	let standbyPreparedForId: string | null = null;
	let standbyPreparePromise: Promise<boolean> | null = null;
	let standbyTransitionInFlight = false;
	let fadeCleanupTimer: ReturnType<typeof setTimeout> | undefined;
	const prefetched = new Map<string, Promise<PreparedStream>>();
	let listeningTrackId: string | null = null;
	const webhookPlayback = new WebhookPlaybackTracker();
	let listeningInterval: ReturnType<typeof setInterval> | undefined;
	let partyControlHandler: ((command: PartyAudioCommand) => boolean) | undefined;
	let inMusicParty = false;
	let artworkUrl = "";
	let artworkToken = 0;
	let paymentRetried = false;

	const current = computed<QueueTrack | null>(() => {
		const index = order.value[position.value];
		return index === undefined ? null : (queue.value[index] ?? null);
	});
	const hasNext = computed(() => repeat.value === "all" || position.value < order.value.length - 1 || musicSettings.value.autoplayRadio);

	function activeAudio(): HTMLAudioElement | null {
		return graph.activeElement();
	}

	function revokeOfflineUrl() {
		if (offlineRevoke) {
			offlineRevoke();
			offlineRevoke = undefined;
		}
	}

	async function detachHls() {
		const player = hlsPlayer;
		hlsPlayer = null;
		hlsPlay = false;
		if (player) {
			adaptiveAudioDestroy = adaptiveAudioDestroy
				.then(async () => {
					const { destroyShakaPlayer } = await import("../components/player/adaptivePlayback");
					await destroyShakaPlayer(player);
				})
				.catch((cause: unknown) => console.warn("Could not stop adaptive audio playback", cause));
		}
		await adaptiveAudioDestroy;
	}

	function setMusicPartyActive(active: boolean) {
		inMusicParty = active;
	}

	function requestPartyControl(command: PartyAudioCommand): boolean {
		return partyControlHandler?.(command) === true;
	}

	function reportPlaying(itemId: string) {
		if (listeningTrackId !== itemId) reportStopped();
		webhookPlayback.play({ kind: "music", itemId }, currentTime.value);
		listeningTrackId = itemId;
		void reportListening(itemId, "playing").catch(() => undefined);
		if (listeningInterval) clearInterval(listeningInterval);
		listeningInterval = setInterval(() => {
			if (listeningTrackId === itemId && isPlaying.value) void reportListening(itemId, "playing").catch(() => undefined);
		}, 60_000);
	}

	function reportStopped() {
		webhookPlayback.pause(currentTime.value);
		if (!listeningTrackId) return;
		const itemId = listeningTrackId;
		listeningTrackId = null;
		if (listeningInterval) clearInterval(listeningInterval);
		listeningInterval = undefined;
		void reportListening(itemId, "stopped").catch(() => undefined);
	}

	function buildOrder(startIndex: number) {
		const indexes = queue.value.map((_, i) => i);
		if (!shuffle.value) {
			order.value = indexes;
			position.value = startIndex;
			return;
		}
		const rest = indexes.filter((i) => i !== startIndex);
		for (let i = rest.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[rest[i], rest[j]] = [rest[j], rest[i]];
		}
		order.value = [startIndex, ...rest];
		position.value = 0;
	}

	function releaseArtwork() {
		if (artworkUrl) URL.revokeObjectURL(artworkUrl);
		artworkUrl = "";
	}

	function setHandler(action: MediaSessionAction, handler: MediaSessionActionHandler | null) {
		try {
			navigator.mediaSession.setActionHandler(action, handler);
		} catch {
			// The browser does not support this action.
		}
	}

	function registerMediaSessionHandlers() {
		if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
		setHandler("play", () => {
			const audio = activeAudio();
			if (!audio || !audio.paused) return;
			if (requestPartyControl({ action: "play" })) return;
			void graph.resumeContext();
			void audio.play();
		});
		setHandler("pause", () => {
			const audio = activeAudio();
			if (!audio || audio.paused || requestPartyControl({ action: "pause" })) return;
			audio.pause();
		});
		setHandler("previoustrack", () => previous());
		setHandler("nexttrack", () => next());
		setHandler("seekbackward", null);
		setHandler("seekforward", null);
		setHandler("seekto", (details) => {
			if (details.seekTime !== undefined && details.seekTime !== null) seek(details.seekTime);
		});
	}

	function playbackPosition(): number {
		if (graph.progressiveActive) return graph.getProgressivePosition();
		const audio = activeAudio();
		return audio ? streamOffset + audio.currentTime : 0;
	}

	function syncDuration() {
		const audio = activeAudio();
		duration.value = knownDuration > 0 ? knownDuration : audio && Number.isFinite(audio.duration) ? streamOffset + audio.duration : 0;
	}

	function browserCanPlay(mimeType: string | undefined, codec: string | undefined): boolean {
		const audio = activeAudio();
		const type = mimeType?.split(";")[0]?.trim();
		if (!audio || !type) return false;
		if (SELF_DESCRIBING_TYPES.has(type)) return audio.canPlayType(type) !== "";
		const codecString = codec ? BROWSER_AUDIO_CODECS[codec.toLowerCase()] : undefined;
		return codecString !== undefined && audio.canPlayType(`${type}; codecs="${codecString}"`) !== "";
	}

	async function startHls(audio: HTMLAudioElement, streamUrl: string, startAt: number, token: number): Promise<boolean> {
		hlsPlay = true;
		const { configureResilientPlayback, configureWidevinePlayer, createShakaPlayer, destroyShakaPlayer, isCriticalShakaError } = await import("../components/player/adaptivePlayback");
		const player = createShakaPlayer(audio);
		hlsPlayer = player;
		configureResilientPlayback(player, { live: false });
		await configureWidevinePlayer(player);
		let loaded = false;
		player.addEventListener("error", (event) => {
			if (!loaded || !isCriticalShakaError(event) || player !== hlsPlayer || token !== loadToken) return;
			console.warn("Encrypted audio stream failed, falling back", event);
			const resumeAt = playbackPosition();
			const resume = isPlaying.value || !audio.paused;
			hlsPlayer = null;
			adaptiveAudioDestroy = adaptiveAudioDestroy.then(() => destroyShakaPlayer(player)).catch((cause: unknown) => console.warn("Could not stop failed adaptive audio playback", cause));
			void adaptiveAudioDestroy.then(() => {
				if (token !== loadToken || !streamBase) return;
				hlsPlay = false;
				streamOffset = resumeAt;
				audio.src = streamUrlAt(resumeAt);
				if (resume) void Promise.resolve(audio.play()).catch(() => undefined);
			});
		});
		try {
			await player.load(buildHlsUrl(streamUrl), startAt > 0 ? startAt : undefined);
			if (token !== loadToken || player !== hlsPlayer) return false;
			loaded = true;
			return true;
		} catch (cause) {
			if (token !== loadToken || player !== hlsPlayer) return false;
			console.warn("Could not load encrypted audio stream, falling back", cause);
			await detachHls();
			return false;
		}
	}

	function streamUrlAt(offset: number, base = streamBase): string {
		const url = buildAudioBitrateUrl(base, audioBitrate.value === ORIGINAL_AUDIO_QUALITY ? FALLBACK_AUDIO_BITRATE : audioBitrate.value);
		return offset > 0 ? `${url}${url.includes("?") ? "&" : "?"}start=${offset.toFixed(2)}` : url;
	}

	function restartAt(targetPos: number) {
		if (graph.progressiveActive) {
			const hasChunk = graph.seekProgressive(targetPos);
			currentTime.value = targetPos;
			if (!hasChunk) {
				isLoading.value = true;
				if (karaokeSocket?.readyState === WebSocket.OPEN) {
					karaokeSocket.send(JSON.stringify({ type: "seek", seconds: targetPos }));
				}
			}
			return;
		}
		if (graph.karaokeActive) {
			graph.seekKaraoke(targetPos);
			currentTime.value = targetPos;
			return;
		}
		const audio = activeAudio();
		if (!audio) return;
		if (directPlay || hlsPlay) {
			audio.currentTime = targetPos;
			currentTime.value = audio.currentTime;
			return;
		}
		if (!streamBase) return;
		const resume = !audio.paused;
		streamOffset = Math.max(0, targetPos);
		currentTime.value = streamOffset;
		audio.src = streamUrlAt(streamOffset);
		if (resume) void Promise.resolve(audio.play()).catch(() => undefined);
	}

	function updatePositionState() {
		const audio = activeAudio();
		if (!audio || typeof navigator === "undefined" || !("mediaSession" in navigator) || duration.value <= 0) return;
		try {
			navigator.mediaSession.setPositionState({ duration: duration.value, playbackRate: audio.playbackRate || 1, position: Math.min(currentTime.value, duration.value) });
		} catch {
			// Position state is optional.
		}
	}

	function updateMediaSession(track: QueueTrack | null) {
		if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
		registerMediaSessionHandlers();
		const token = ++artworkToken;
		navigator.mediaSession.metadata = track ? new MediaMetadata({ title: track.title, artist: track.artist ?? "", album: track.album ?? "" }) : null;
		if (!track?.art) return;
		const { itemId, index, version } = track.art;
		void fetchHomeImage(itemId, index, 512, version)
			.then((blob) => {
				if (token !== artworkToken) return;
				releaseArtwork();
				artworkUrl = URL.createObjectURL(blob);
				navigator.mediaSession.metadata = new MediaMetadata({
					title: track.title,
					artist: track.artist ?? "",
					album: track.album ?? "",
					artwork: [{ src: artworkUrl, sizes: "512x512", type: blob.type || "image/jpeg" }],
				});
			})
			.catch(() => undefined);
	}

	function applyAudioProcessing() {
		graph.applyEqualizer(musicSettings.value.eqEnabled, musicSettings.value.eqBands);
		graph.applyNormalization(computeNormalizationGain(currentAnalysis, musicSettings.value.normalizationMode, musicSettings.value.preampDb));
		graph.setMasterVolume(volume.value);
	}

	function scheduleStateSync() {
		if (!getAccessToken() || inMusicParty) return;
		clearTimeout(stateSyncTimer);
		stateSyncTimer = setTimeout(() => {
			const rawIndex = order.value[position.value] ?? -1;
			void updateMusicQueueState({
				currentIndex: rawIndex,
				positionSeconds: currentTime.value,
				shuffle: shuffle.value,
				repeatMode: repeat.value,
			}).catch(() => undefined);
		}, 1500);
	}

	function scheduleQueueSync() {
		if (!getAccessToken() || inMusicParty) return;
		clearTimeout(queueSyncTimer);
		queueSyncTimer = setTimeout(() => {
			const rawIndex = order.value[position.value] ?? -1;
			void replaceMusicQueue(
				queue.value.map((t) => ({ itemId: t.id, sourceContext: t.sourceContext ?? null })),
				{
					currentIndex: rawIndex,
					positionSeconds: currentTime.value,
					shuffle: shuffle.value,
					repeatMode: repeat.value,
				},
			).catch(() => undefined);
		}, 600);
	}

	function refreshPlayback() {
		const audio = activeAudio();
		if (!audio) return;
		currentTime.value = playbackPosition();
		syncDuration();
		isPlaying.value = !audio.paused && !audio.ended;
		if (isPlaying.value && current.value) reportPlaying(current.value.id);
		else reportStopped();
		updatePositionState();
	}

	function resolveStreamUrl(id: string): Promise<PreparedStream> {
		let promise = prefetched.get(id);
		if (!promise) {
			promise = getItemPlaybackInfo(id).then((info) => ({
				streamUrl: info.mediaSource.streamUrl,
				audioAnalysis: (info as { audioAnalysis?: AudioAnalysis }).audioAnalysis,
			}));
			promise.catch(() => prefetched.delete(id));
			prefetched.set(id, promise);
		}
		return promise;
	}

	function upcomingTrack(): { index: number; track: QueueTrack } | null {
		const nextIndex = position.value + 1 < order.value.length ? position.value + 1 : repeat.value === "all" ? 0 : -1;
		const queueIdx = order.value[nextIndex];
		const track = queueIdx === undefined ? null : (queue.value[queueIdx] ?? null);
		return track ? { index: nextIndex, track } : null;
	}

	function prefetchNext() {
		const upcoming = upcomingTrack();
		if (upcoming) void resolveStreamUrl(upcoming.track.id).catch(() => undefined);
	}

	async function resolveOfflineAudio(trackId: string): Promise<{ url: string; lyrics: string | null; revoke?: () => void } | null> {
		const legacy = await offlineAudioStore.getOfflineAudioSource(trackId);
		if (legacy) return legacy;
		const unified = await offlineDownloadsStore.getOfflinePlaybackSource(trackId);
		if (unified) return { url: unified.url, lyrics: unified.record.lyrics, revoke: unified.revoke };
		return null;
	}

	async function prepareStandbyDeck(): Promise<boolean> {
		const upcoming = upcomingTrack();
		const standby = graph.standbyElement();
		if (!upcoming || !standby || inMusicParty) return false;
		if (standbyPreparedForId === upcoming.track.id && standby.getAttribute("src")) return true;
		if (standbyPreparePromise && standbyPreparedForId === upcoming.track.id) return standbyPreparePromise;

		standbyPreparedForId = upcoming.track.id;
		standbyPreparePromise = (async () => {
			try {
				const offline = await resolveOfflineAudio(upcoming.track.id);
				if (offline) {
					standby.src = offline.url;
					standby.load();
					return true;
				}
				const prepared = await resolveStreamUrl(upcoming.track.id);
				const [infoErr, info] = await catchError(getStreamInfo(prepared.streamUrl));
				const canDirect = audioBitrate.value === ORIGINAL_AUDIO_QUALITY && !infoErr && info?.directAllowed !== false && Boolean(info?.source?.audioCodec) && browserCanPlay(info.mimeType, info.source.audioCodec);
				standby.src = canDirect ? prepared.streamUrl : streamUrlAt(0, prepared.streamUrl);
				standby.load();
				return true;
			} catch {
				standbyPreparedForId = null;
				return false;
			} finally {
				standbyPreparePromise = null;
			}
		})();
		return standbyPreparePromise;
	}

	async function triggerCrossfadeTransition() {
		if (standbyTransitionInFlight || inMusicParty || repeat.value === "one") return;
		const upcoming = upcomingTrack();
		const standby = graph.standbyElement();
		const outgoing = activeAudio();
		if (!upcoming || !standby || !outgoing) return;

		standbyTransitionInFlight = true;
		clearTimeout(fadeCleanupTimer);
		try {
			const ready = await prepareStandbyDeck();
			if (!ready || !standby.getAttribute("src")) {
				standbyTransitionInFlight = false;
				return;
			}
			const prepared = await resolveStreamUrl(upcoming.track.id).catch(() => undefined);
			const nextNorm = computeNormalizationGain(prepared?.audioAnalysis, musicSettings.value.normalizationMode, musicSettings.value.preampDb);
			const fadeSec = musicSettings.value.crossfadeSeconds;

			standby.defaultPlaybackRate = inMusicParty ? 1 : playbackRate.value;
			standby.playbackRate = inMusicParty ? 1 : playbackRate.value;
			standby.preservesPitch = true;
			await graph.resumeContext();
			graph.swapDecks(fadeSec, nextNorm);

			position.value = upcoming.index;
			currentAnalysis = prepared?.audioAnalysis;
			streamBase = prepared?.streamUrl ?? "";
			streamOffset = 0;
			knownDuration = upcoming.track.durationSeconds ?? 0;
			activeDeck.value = graph.activeDeckId;
			audioEngine.value = graph.webaudioActive ? "webaudio" : "web";

			await standby.play().catch(() => undefined);
			isPlaying.value = !standby.paused;
			updateMediaSession(upcoming.track);
			void loadLyrics(streamBase, ++loadToken, upcoming.track.id);
			prefetchNext();
			scheduleStateSync();
			standbyPreparedForId = null;
			standbyTransitionInFlight = false;

			fadeCleanupTimer = setTimeout(() => {
				if (graph.activeElement() !== outgoing) {
					outgoing.pause();
					outgoing.removeAttribute("src");
				}
			}, Math.max(100, fadeSec * 1000 + 150));
		} catch {
			standbyTransitionInFlight = false;
		}
	}

	function applyDuration(seconds: number) {
		if (!Number.isFinite(seconds) || seconds <= 0) return;
		knownDuration = seconds;
		syncDuration();
		updatePositionState();
	}

	async function loadLyrics(streamUrl: string, token: number, trackId?: string) {
		lyricsLoading.value = true;
		try {
			if (trackId) {
				const offline = await resolveOfflineAudio(trackId);
				if (offline?.lyrics) {
					if (token === loadToken) lyrics.value = parseLrc(offline.lyrics);
					return;
				}
			}
			if (!streamUrl) return;
			const [err, text] = await catchError(Promise.resolve().then(() => getTrackLyrics(streamUrl)));
			if (token === loadToken) {
				if (err || !text) lyrics.value = null;
				else {
					try {
						lyrics.value = parseLrc(text);
					} catch {
						lyrics.value = null;
					}
				}
			}
		} finally {
			if (token === loadToken) lyricsLoading.value = false;
		}
	}

	async function loadCurrent(autoplay = true, startAt = 0): Promise<void> {
		const track = current.value;
		cancelKaraokePrep();
		graph.exitKaraokeMode();
		karaokeEnabled.value = false;
		karaokeState.value = "idle";
		karaokeProgress.value = 0;
		karaokeError.value = null;
		const audio = activeAudio();
		if (!audio || !track) return;
		const token = ++loadToken;
		isLoading.value = true;
		error.value = "";
		standbyPreparedForId = null;
		revokeOfflineUrl();
		await graph.resumeContext();
		audioEngine.value = graph.webaudioActive ? "webaudio" : "web";
		activeDeck.value = graph.activeDeckId;
		lyrics.value = null;
		currentTime.value = Math.max(0, startAt);
		duration.value = track.durationSeconds ?? 0;
		knownDuration = track.durationSeconds ?? 0;
		await detachHls();
		directPlay = false;
		streamOffset = Math.max(0, startAt);
		streamBase = "";
		currentAnalysis = undefined;
		nativeNavigationArtworkUri.value = null;

		if (Capacitor.isNativePlatform()) {
			void trackNativeArtworkWrite(cacheNativeNavigationArtwork(track))
				.then((url) => {
					if (token === loadToken) nativeNavigationArtworkUri.value = url ?? null;
				})
				.catch((cause: unknown) => console.warn("Could not prepare native navigation artwork", cause));
		}
		updateMediaSession(track);

		function handleLoadError(cause: Error) {
			if (token !== loadToken) return;
			if ((cause as { name?: string }).name !== "AbortError") error.value = "error";
			isPlaying.value = false;
		}

		try {
			const offlineSource = await resolveOfflineAudio(track.id);
			if (offlineSource && token === loadToken) {
				directPlay = true;
				offlineRevoke = offlineSource.revoke;
				audio.src = offlineSource.url;
				audio.defaultPlaybackRate = inMusicParty ? 1 : playbackRate.value;
				audio.playbackRate = inMusicParty ? 1 : playbackRate.value;
				audio.preservesPitch = true;
				if (streamOffset > 0) audio.currentTime = streamOffset;
				streamOffset = 0;
				applyAudioProcessing();
				if (offlineSource.lyrics) {
					try {
						lyrics.value = parseLrc(offlineSource.lyrics);
					} catch {
						lyrics.value = null;
					}
				}
				if (autoplay) {
					const [playError] = await catchError(Promise.resolve().then(() => audio.play()));
					if (playError) handleLoadError(playError);
				} else audio.pause();
				return;
			}

			const [streamError, prepared] = await catchError(Promise.resolve().then(() => resolveStreamUrl(track.id)));
			if (streamError) {
				if (token === loadToken && !paymentRetried) {
					const unlocked = await paymentsStore.handlePaymentRequired(streamError, track.id, track.title);
					if (unlocked === true) {
						paymentRetried = true;
						isLoading.value = false;
						return loadCurrent(autoplay, startAt).finally(() => (paymentRetried = false));
					}
					if (unlocked === false) {
						error.value = "error";
						isLoading.value = false;
						isPlaying.value = false;
						return;
					}
				}
				handleLoadError(streamError);
				return;
			}
			prefetched.delete(track.id);
			if (token !== loadToken) return;

			streamBase = prepared.streamUrl;
			currentAnalysis = prepared.audioAnalysis;
			applyAudioProcessing();

			const infoRequest = catchError(getStreamInfo(prepared.streamUrl));
			if (audioBitrate.value === ORIGINAL_AUDIO_QUALITY) {
				const [infoError, info] = await infoRequest;
				if (token !== loadToken) return;
				directPlay = !infoError && info?.directAllowed !== false && Boolean(info?.source?.audioCodec) && browserCanPlay(info.mimeType, info.source.audioCodec);
			}
			const isRemoteStream = prepared.streamUrl.includes("/api/playback/remote-stream");
			const canHls = !isRemoteStream && audioBitrate.value === ORIGINAL_AUDIO_QUALITY && !directPlay && canPlayHlsAudio();
			audio.defaultPlaybackRate = inMusicParty ? 1 : playbackRate.value;
			audio.playbackRate = inMusicParty ? 1 : playbackRate.value;
			audio.preservesPitch = true;
			if (directPlay) {
				audio.src = prepared.streamUrl;
				if (streamOffset > 0) audio.currentTime = streamOffset;
				streamOffset = 0;
			} else if (canHls) {
				const hlsStarted = await startHls(audio, prepared.streamUrl, streamOffset, token);
				if (token !== loadToken) return;
				if (hlsStarted) streamOffset = 0;
				else audio.src = streamUrlAt(streamOffset);
			} else {
				audio.src = streamUrlAt(streamOffset);
			}
			prefetchNext();
			void loadLyrics(prepared.streamUrl, token, track.id);
			void infoRequest.then(([infoError, info]) => {
				if (!infoError && token === loadToken && info?.source?.durationSeconds) applyDuration(info.source.durationSeconds);
			});
			if (autoplay) {
				const [playError] = await catchError(Promise.resolve().then(() => audio.play()));
				if (playError) handleLoadError(playError);
			} else audio.pause();
		} finally {
			if (token === loadToken) isLoading.value = false;
		}
	}

	let lastAudiobookSaveAt = 0;

	function saveAudiobookProgress(force = false) {
		const track = current.value;
		if (!track?.isAudiobook || !getAccessToken()) return;
		const now = Date.now();
		if (!force && now - lastAudiobookSaveAt < 10_000) return;
		lastAudiobookSaveAt = now;
		const targetId = track.albumId || track.id;
		const trackPos = Math.max(0, Math.floor(playbackPosition()));
		const trackDur = Math.max(0, Math.floor(duration.value || track.durationSeconds || 0));
		let totalPos = trackPos;
		let totalDur = trackDur;
		if (queue.value.length > 1) {
			const currentIdx = queue.value.findIndex((t) => t.id === track.id);
			let beforeSec = 0;
			let allDur = 0;
			for (let i = 0; i < queue.value.length; i++) {
				const d = Math.max(0, Math.floor(queue.value[i]?.durationSeconds ?? 0));
				if (i === currentIdx) {
					beforeSec = allDur;
					allDur += Math.max(d, trackDur);
				} else {
					allDur += d;
				}
			}
			totalPos = beforeSec + trackPos;
			totalDur = allDur;
		}
		const locator = JSON.stringify({ trackId: track.id, positionSeconds: trackPos });
		void saveWatchProgress(targetId, totalPos, totalDur, locator).catch(() => undefined);
	}

	function loadQueue(tracks: QueueTrack[], startIndex = 0, sync = true, startAt = 0) {
		if (tracks.length === 0) return;
		queue.value = tracks;
		buildOrder(Math.min(Math.max(startIndex, 0), tracks.length - 1));
		if (sync) scheduleQueueSync();
		void loadCurrent(true, startAt);
	}

	function playQueue(tracks: QueueTrack[], startIndex = 0, startAt = 0) {
		const track = tracks[Math.min(Math.max(startIndex, 0), tracks.length - 1)];
		if (track && requestPartyControl({ action: "change-item", itemId: track.id })) return;
		loadQueue(tracks, startIndex, true, startAt);
	}

	function playNext(tracks: QueueTrack[]) {
		if (tracks.length === 0) return;
		if (queue.value.length === 0) {
			playQueue(tracks, 0);
			return;
		}
		const insertRawAt = (order.value[position.value] ?? queue.value.length - 1) + 1;
		queue.value = [...queue.value.slice(0, insertRawAt), ...tracks, ...queue.value.slice(insertRawAt)];
		buildOrder(order.value[position.value] ?? 0);
		scheduleQueueSync();
		if (getAccessToken()) {
			void addMusicQueueItems(
				tracks.map((t) => t.id),
				"next",
			).catch(() => undefined);
		}
	}

	function addToQueue(tracks: QueueTrack[]) {
		if (tracks.length === 0) return;
		if (queue.value.length === 0) {
			playQueue(tracks, 0);
			return;
		}
		const currentRaw = order.value[position.value] ?? 0;
		queue.value = [...queue.value, ...tracks];
		buildOrder(currentRaw);
		scheduleQueueSync();
		if (getAccessToken()) {
			void addMusicQueueItems(
				tracks.map((t) => t.id),
				"end",
			).catch(() => undefined);
		}
	}

	function removeFromQueue(index: number) {
		if (index < 0 || index >= queue.value.length) return;
		const targetEntryId = queue.value[index]?.entryId;
		const currentRaw = order.value[position.value] ?? 0;
		const nextQueue = queue.value.filter((_, i) => i !== index);
		if (nextQueue.length === 0) {
			stop();
			return;
		}
		queue.value = nextQueue;
		const nextRaw = index < currentRaw ? currentRaw - 1 : Math.min(currentRaw, nextQueue.length - 1);
		buildOrder(nextRaw);
		if (index === currentRaw) void loadCurrent(isPlaying.value);
		if (targetEntryId && getAccessToken()) {
			void removeMusicQueueEntry(targetEntryId).catch(() => undefined);
		} else {
			scheduleQueueSync();
		}
	}

	function moveQueueItem(fromIndex: number, toIndex: number) {
		if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= queue.value.length || toIndex >= queue.value.length) return;
		const currentTrack = current.value;
		const updated = [...queue.value];
		const [moved] = updated.splice(fromIndex, 1);
		updated.splice(toIndex, 0, moved);
		queue.value = updated;
		const nextRaw = currentTrack ? updated.indexOf(currentTrack) : 0;
		buildOrder(Math.max(0, nextRaw));
		const entryIds = updated.map((t) => t.entryId).filter((id): id is string => Boolean(id));
		if (entryIds.length === updated.length && getAccessToken()) {
			void reorderMusicQueue(entryIds).catch(() => undefined);
		} else {
			scheduleQueueSync();
		}
	}

	function clearQueue() {
		stop();
	}

	async function saveQueueAsPlaylist(name: string, isPublic = false) {
		if (queue.value.length === 0) return null;
		await replaceMusicQueue(queue.value.map((t) => ({ itemId: t.id, sourceContext: t.sourceContext ?? null })));
		return saveMusicQueueAsPlaylist(name, isPublic);
	}

	async function startRadio(params: MusicRadioParams, playImmediately = true) {
		const tracks = await getMusicRadio(params);
		if (tracks.length === 0) return [];
		if (playImmediately) {
			playQueue(tracks, 0);
		} else {
			addToQueue(tracks);
		}
		return tracks;
	}

	async function hydrateQueueFromServer() {
		if (!getAccessToken() || queue.value.length > 0) return;
		const [err, res] = await catchError(getMusicQueue());
		if (err || !res || res.items.length === 0) return;
		queue.value = res.items;
		shuffle.value = res.state.shuffle;
		repeat.value = res.state.repeatMode;
		buildOrder(Math.max(0, Math.min(res.state.currentIndex, res.items.length - 1)));
		await loadCurrent(false, res.state.positionSeconds);
	}

	async function applyPartyPlayback(track: QueueTrack, targetPosition: number, shouldPlay: boolean) {
		const changed = current.value?.id !== track.id;
		if (changed) {
			queue.value = [track];
			order.value = [0];
			position.value = 0;
			await loadCurrent(shouldPlay);
		}
		if (current.value?.id !== track.id) return;
		const audio = activeAudio();
		if (!audio) return;
		const boundedPosition = Math.max(0, Math.min(targetPosition, duration.value || targetPosition));
		if (Math.abs(playbackPosition() - boundedPosition) > 0.15) restartAt(boundedPosition);
		if (shouldPlay && audio.paused) await audio.play();
		else if (!shouldPlay && !audio.paused) audio.pause();
	}

	function correctPartyDrift(targetPos: number) {
		const audio = activeAudio();
		if (!Number.isFinite(targetPos) || !audio) return;
		const drift = targetPos - playbackPosition();
		if (Math.abs(drift) >= 1) {
			audio.playbackRate = 1;
			restartAt(Math.max(0, Math.min(targetPos, duration.value || targetPos)));
		} else if (Math.abs(drift) >= 0.15) {
			audio.playbackRate = Math.max(0.97, Math.min(1.03, 1 + drift * 0.03));
		} else {
			audio.playbackRate = 1;
		}
	}

	function setPartyControlHandler(handler: ((command: PartyAudioCommand) => boolean) | undefined) {
		partyControlHandler = handler;
	}

	function skipTo(nextPosition: number) {
		position.value = nextPosition;
		scheduleStateSync();
		void loadCurrent();
	}

	async function next(auto = false) {
		const audio = activeAudio();
		if (position.value >= 0 && repeat.value === "one" && auto && current.value) {
			if (requestPartyControl({ action: "seek", position: 0 })) return;
		}
		if (auto && sleepTimerMode.value === "end_of_track") {
			clearSleepTimer();
			if (audio && !audio.paused) audio.pause();
			isPlaying.value = false;
			return;
		}
		const nextIndex = position.value + 1 < order.value.length ? position.value + 1 : repeat.value === "all" ? 0 : -1;
		const nextTrack = order.value[nextIndex] === undefined ? null : queue.value[order.value[nextIndex]];
		if (nextTrack && requestPartyControl({ action: "change-item", itemId: nextTrack.id })) return;
		if (auto && !nextTrack && current.value && requestPartyControl({ action: "pause" })) return;
		if (auto && repeat.value === "one" && audio) {
			restartAt(0);
			void audio.play();
			return;
		}
		if (position.value < order.value.length - 1) {
			skipTo(position.value + 1);
			return;
		}
		if (repeat.value === "all" && order.value.length > 0) {
			skipTo(0);
			return;
		}
		if (auto && musicSettings.value.autoplayRadio && current.value) {
			const radioTracks = await getMusicRadio({
				seedTrackId: current.value.id,
				excludeIds: queue.value.map((t) => t.id),
				limit: 15,
			}).catch(() => []);
			if (radioTracks.length > 0) {
				const startAtIdx = queue.value.length;
				queue.value = [...queue.value, ...radioTracks];
				order.value = [...order.value, ...radioTracks.map((_, i) => startAtIdx + i)];
				skipTo(position.value + 1);
				scheduleQueueSync();
				return;
			}
		}
		if (auto) isPlaying.value = false;
	}

	function previous() {
		const audio = activeAudio();
		if (!audio) return;
		if (playbackPosition() > 3 || position.value === 0) {
			if (requestPartyControl({ action: "seek", position: 0 })) return;
			restartAt(0);
			return;
		}
		const previousTrack = queue.value[order.value[position.value - 1]];
		if (previousTrack && requestPartyControl({ action: "change-item", itemId: previousTrack.id })) return;
		skipTo(position.value - 1);
	}

	function toggle() {
		if (graph.progressiveActive) {
			if (requestPartyControl({ action: isPlaying.value ? "pause" : "play" })) return;
			void graph.resumeContext();
			if (graph.isProgressivePlaying()) graph.pauseProgressive();
			else void graph.playProgressive();
			return;
		}
		const audio = activeAudio();
		if (!audio || !current.value) return;
		if (requestPartyControl({ action: isPlaying.value ? "pause" : "play" })) return;
		void graph.resumeContext();
		if (graph.karaokeActive) {
			if (audio.paused) void graph.playKaraoke();
			else graph.pauseKaraoke();
			return;
		}
		if (audio.paused) void audio.play();
		else audio.pause();
	}

	function applyRemoteCommand(command: RemoteAudioCommand): boolean {
		const audio = activeAudio();
		if (!audio || !current.value) return false;
		if (command.action === "play") {
			if (audio.paused) void audio.play().catch(() => undefined);
		} else if (command.action === "pause") {
			if (!audio.paused) audio.pause();
		} else if (command.action === "seek") {
			const target = Math.max(0, Math.min(command.position, duration.value || command.position));
			currentTime.value = target;
			restartAt(target);
		} else if (command.action === "volume") {
			setVolume(command.muted ? 0 : command.volume);
		} else {
			return false;
		}
		return true;
	}

	function seek(seconds: number, immediate = false) {
		const audio = activeAudio();
		if (!audio || !Number.isFinite(seconds)) return;
		const targetPos = Math.max(0, Math.min(seconds, duration.value || seconds));
		if (requestPartyControl({ action: "seek", position: targetPos })) return;
		currentTime.value = targetPos;
		clearTimeout(seekTimer);
		seekTimer = undefined;
		if (immediate) {
			restartAt(targetPos);
			scheduleStateSync();
			return;
		}
		seekTimer = setTimeout(() => {
			seekTimer = undefined;
			restartAt(targetPos);
			scheduleStateSync();
		}, 200);
	}

	function setVolume(value: number) {
		volume.value = Math.max(0, Math.min(1, value));
		graph.setMasterVolume(volume.value);
		try {
			localStorage.setItem("flixer.volume", String(volume.value));
		} catch {
			// Ignore storage errors.
		}
	}

	function setPlaybackRate(rate: number) {
		const clamped = Math.max(0.5, Math.min(2, rate));
		playbackRate.value = clamped;
		if (!inMusicParty) {
			graph.setKaraokePlaybackRate(clamped);
			graph.setProgressivePlaybackRate(clamped);
			for (const id of ["A", "B"] as const) {
				const el = graph.getDeckElement(id);
				if (el) {
					el.defaultPlaybackRate = clamped;
					el.playbackRate = clamped;
					el.preservesPitch = true;
				}
			}
		}
		updatePositionState();
	}

	function updateMusicSettings(partial: Partial<MusicAudioSettings>) {
		musicSettings.value = {
			...musicSettings.value,
			...partial,
			eqBands: partial.eqBands ? ([...partial.eqBands] as EqBandGains) : musicSettings.value.eqBands,
		};
		try {
			localStorage.setItem(MUSIC_SETTINGS_KEY, JSON.stringify(musicSettings.value));
		} catch {
			// Ignore storage errors.
		}
		applyAudioProcessing();
		if (getAccessToken()) {
			void updatePreferences({ musicSettings: musicSettings.value as unknown as Record<string, unknown> }).catch(() => undefined);
		}
	}

	function clearSleepTimer() {
		if (sleepInterval) clearInterval(sleepInterval);
		sleepInterval = undefined;
		sleepTimerMode.value = null;
		sleepTimerRemaining.value = null;
		graph.setMasterVolume(volume.value);
	}

	function setSleepTimer(target: SleepTimerTarget) {
		clearSleepTimer();
		if (target === null) return;
		if (target === "end_of_track") {
			sleepTimerMode.value = "end_of_track";
			return;
		}
		const seconds = Math.max(60, Math.round(target * 60));
		sleepTimerMode.value = "minutes";
		sleepTimerRemaining.value = seconds;
		sleepInterval = setInterval(() => {
			if (sleepTimerRemaining.value === null) return;
			const nextSec = sleepTimerRemaining.value - 1;
			sleepTimerRemaining.value = nextSec;
			if (nextSec <= 5 && nextSec > 0) {
				graph.setMasterVolume(volume.value * (nextSec / 5));
			}
			if (nextSec <= 0) {
				const audio = activeAudio();
				if (audio && !audio.paused) audio.pause();
				clearSleepTimer();
			}
		}, 1000);
	}

	function setAudioBitrate(value: number) {
		if (!isAudioQuality(value) || audioBitrate.value === value) return;
		audioBitrate.value = value;
		try {
			localStorage.setItem(AUDIO_BITRATE_KEY, String(value));
		} catch {
			// Ignore storage errors.
		}
		if (!current.value) return;

		const resumeAt = currentTime.value;
		const shouldResume = isPlaying.value;
		isPlaying.value = false;
		void loadCurrent(shouldResume, resumeAt);
	}

	function toggleShuffle() {
		shuffle.value = !shuffle.value;
		const index = order.value[position.value];
		if (index !== undefined) buildOrder(index);
		scheduleStateSync();
	}

	function cycleRepeat() {
		repeat.value = repeat.value === "off" ? "all" : repeat.value === "all" ? "one" : "off";
		scheduleStateSync();
	}

	function stop() {
		if (requestPartyControl({ action: "pause" })) return;
		loadToken++;
		cancelKaraokePrep();
		graph.exitKaraokeMode();
		karaokeEnabled.value = false;
		karaokeState.value = "idle";
		karaokeProgress.value = 0;
		karaokeError.value = null;
		clearSleepTimer();
		reportStopped();
		webhookPlayback.stop(currentTime.value);
		void detachHls();
		revokeOfflineUrl();
		for (const id of ["A", "B"] as const) {
			const el = graph.getDeckElement(id);
			el?.pause();
			if (el) el.playbackRate = 1;
			el?.removeAttribute("src");
		}
		queue.value = [];
		order.value = [];
		position.value = -1;
		nativeNavigationArtworkUri.value = null;
		audioEngine.value = null;
		lyrics.value = null;
		lyricsOpen.value = false;
		isPlaying.value = false;
		isLoading.value = false;
		standbyPreparedForId = null;
		prefetched.clear();
		updateMediaSession(null);
		releaseArtwork();
		if (getAccessToken()) {
			void replaceMusicQueue([], { currentIndex: -1, positionSeconds: 0 }).catch(() => undefined);
		}
	}

	function attachDeckListeners(deckId: "A" | "B") {
		const audio = graph.getDeckElement(deckId);
		if (!audio) return;
		audio.volume = Math.max(0, Math.min(1, volume.value));
		audio.addEventListener("play", () => {
			if (graph.karaokeActive || graph.activeDeckId !== deckId) return;
			if (!inMusicParty) {
				audio.defaultPlaybackRate = playbackRate.value;
				audio.playbackRate = playbackRate.value;
				audio.preservesPitch = true;
			}
			isPlaying.value = true;
			const track = current.value;
			if (track) reportPlaying(track.id);
			if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
				registerMediaSessionHandlers();
				navigator.mediaSession.playbackState = "playing";
			}
			updatePositionState();
		});
		audio.addEventListener("pause", () => {
			if (graph.karaokeActive || graph.activeDeckId !== deckId || standbyTransitionInFlight) return;
			isPlaying.value = false;
			reportStopped();
			saveAudiobookProgress(true);
			scheduleStateSync();
			if (typeof navigator !== "undefined" && "mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
		});
		audio.addEventListener("timeupdate", () => {
			if (graph.karaokeActive || graph.activeDeckId !== deckId) return;
			const pos = playbackPosition();
			if (seekTimer === undefined) currentTime.value = pos;
			saveAudiobookProgress(false);
			const total = duration.value;
			if (total > 0 && !inMusicParty && repeat.value !== "one") {
				const remaining = total - pos;
				const crossfade = musicSettings.value.crossfadeSeconds;
				if (remaining <= Math.max(15, crossfade + 5) && remaining > 0.5 && (musicSettings.value.gaplessEnabled || crossfade > 0)) {
					void prepareStandbyDeck();
				}
				if (crossfade > 0 && remaining <= crossfade && remaining > 0.1) {
					void triggerCrossfadeTransition();
				}
			}
		});
		audio.addEventListener("durationchange", () => {
			if (graph.karaokeActive || graph.activeDeckId !== deckId) return;
			syncDuration();
			updatePositionState();
		});
		audio.addEventListener("seeked", () => {
			if (!graph.karaokeActive && graph.activeDeckId === deckId) {
				updatePositionState();
				saveAudiobookProgress(true);
			}
		});
		audio.addEventListener("ended", () => {
			if (graph.karaokeActive || graph.activeDeckId !== deckId || standbyTransitionInFlight) return;
			reportStopped();
			saveAudiobookProgress(true);
			webhookPlayback.stop(currentTime.value);
			if (musicSettings.value.gaplessEnabled && !inMusicParty && repeat.value !== "one" && standbyPreparedForId) {
				void triggerCrossfadeTransition();
				return;
			}
			void next(true);
		});
		audio.addEventListener("error", () => {
			if (graph.activeDeckId !== deckId || hlsPlayer || hlsPlay) return;
			if (!audio.getAttribute("src")) return;
			if ((directPlay || hlsPlay) && streamBase) {
				const resumeAt = playbackPosition();
				const resume = isPlaying.value || !audio.paused;
				directPlay = false;
				hlsPlay = false;
				streamOffset = resumeAt;
				audio.src = streamUrlAt(resumeAt);
				if (resume) void Promise.resolve(audio.play()).catch(() => undefined);
				return;
			}
			error.value = "error";
		});
	}

	function cancelKaraokePrep() {
		karaokeGeneration++;
		if (karaokeSocket) {
			karaokeSocket.close();
			karaokeSocket = null;
		}
	}

	async function enterReadyKaraoke(trackId: string, gen: number) {
		const token = getAccessToken();
		const vocalsUrl = buildKaraokeStemUrl(trackId, "vocals", token);
		const instUrl = buildKaraokeStemUrl(trackId, "instrumental", token);
		const [enterErr] = await catchError(
			graph.enterKaraokeMode(vocalsUrl, instUrl, playbackPosition(), vocalVolume.value, isPlaying.value, playbackRate.value),
		);
		if (gen !== karaokeGeneration || current.value?.id !== trackId || !karaokeEnabled.value) {
			graph.exitKaraokeMode();
			return;
		}
		if (enterErr) {
			karaokeState.value = "error";
			karaokeError.value = "Could not load separated audio stems";
			return;
		}
		karaokeProgress.value = 100;
		karaokeState.value = "ready";
	}

	async function activateKaraokeForTrack(trackId: string) {
		if (!karaokeEnabled.value || current.value?.id !== trackId || inMusicParty) return;
		const gen = ++karaokeGeneration;
		if (karaokeSocket) {
			karaokeSocket.close();
			karaokeSocket = null;
		}
		karaokeState.value = "preparing";
		karaokeProgress.value = 0;
		karaokeError.value = null;

		let [prepErr, initial] = await catchError(prepareKaraoke(trackId, playbackPosition()));
		if (prepErr && gen === karaokeGeneration && current.value?.id === trackId && karaokeEnabled.value) {
			await new Promise((r) => setTimeout(r, 800));
			if (gen !== karaokeGeneration || current.value?.id !== trackId || !karaokeEnabled.value) return;
			[prepErr, initial] = await catchError(prepareKaraoke(trackId, playbackPosition()));
		}
		if (gen !== karaokeGeneration || current.value?.id !== trackId || !karaokeEnabled.value) return;
		if (prepErr || !initial) {
			karaokeState.value = "error";
			const serverMsg = (prepErr as { response?: { data?: { message?: string } } } | null)?.response?.data?.message;
			karaokeError.value = serverMsg || (prepErr ? "Karaoke service unavailable" : "Failed to prepare Karaoke");
			return;
		}
		if (initial.status === "ready") {
			await enterReadyKaraoke(trackId, gen);
			return;
		}
		if (initial.status === "failed") {
			karaokeState.value = "error";
			karaokeError.value = initial.error ?? "Vocal separation failed";
			return;
		}
		karaokeProgress.value = initial.progress ?? 0;

		const fetchedChunks = new Set<number>();
		let enteredProgressive = false;
		const chunkDuration = initial.chunkDurationSeconds ?? 10;

		async function handleChunkReady(chunkIndex: number, startSeconds: number, totalDuration?: number | null) {
			if (fetchedChunks.has(chunkIndex)) return;
			fetchedChunks.add(chunkIndex);
			const token = getAccessToken();
			const vUrl = buildKaraokeChunkUrl(trackId, chunkIndex, "vocals", token);
			const iUrl = buildKaraokeChunkUrl(trackId, chunkIndex, "instrumental", token);
			const [fetchErr, buffers] = await catchError(
				Promise.all([
					fetch(vUrl).then((r) => {
						if (!r.ok) throw new Error(`HTTP ${r.status}`);
						return r.arrayBuffer();
					}),
					fetch(iUrl).then((r) => {
						if (!r.ok) throw new Error(`HTTP ${r.status}`);
						return r.arrayBuffer();
					}),
				]),
			);
			if (gen !== karaokeGeneration || current.value?.id !== trackId || !karaokeEnabled.value) return;
			if (fetchErr || !buffers) return;
			const ok = await graph.pushKaraokeChunk(chunkIndex, startSeconds, buffers[0], buffers[1]).catch(() => false);
			if (!ok || gen !== karaokeGeneration || current.value?.id !== trackId || !karaokeEnabled.value) return;

			if (!enteredProgressive && graph.hasProgressiveChunkAt(playbackPosition())) {
				enteredProgressive = true;
				const totalDur = totalDuration && totalDuration > 0 ? totalDuration : duration.value;
				const started = await graph.enterProgressiveKaraokeMode(
					playbackPosition(),
					totalDur,
					vocalVolume.value,
					isPlaying.value,
					playbackRate.value,
					{
						onTimeUpdate: (pos) => {
							if (seekTimer === undefined) currentTime.value = pos;
						},
						onBuffering: (buffering) => {
							isLoading.value = buffering;
						},
						onPlayStateChange: (playing) => {
							isPlaying.value = playing;
							if (playing) reportPlaying(trackId);
							else {
								reportStopped();
								scheduleStateSync();
							}
						},
						onEnded: () => {
							reportStopped();
							webhookPlayback.stop(currentTime.value);
							void next(true);
						},
					},
				);
				if (started) {
					karaokeState.value = "ready";
				}
			}
		}

		if (Array.isArray(initial.chunksReady)) {
			for (const idx of initial.chunksReady) {
				void handleChunkReady(idx, idx * chunkDuration, initial.durationSeconds);
			}
		}

		const token = getAccessToken();
		if (!token || typeof WebSocket === "undefined") return;
		const ws = new WebSocket(buildApiWebSocketUrl("/music/karaoke/live"));
		karaokeSocket = ws;

		ws.onopen = () => {
			if (gen !== karaokeGeneration || karaokeSocket !== ws) {
				ws.close();
				return;
			}
			ws.send(JSON.stringify({ type: "auth", token }));
		};

		ws.onmessage = (event) => {
			if (gen !== karaokeGeneration || current.value?.id !== trackId || !karaokeEnabled.value) {
				ws.close();
				return;
			}
			let msg: ({ type?: string } & Partial<KaraokeStatusResponse>) | undefined;
			try {
				msg = JSON.parse(String(event.data)) as { type?: string } & Partial<KaraokeStatusResponse>;
			} catch {
				return;
			}
			if (msg.type === "ready") {
				ws.send(JSON.stringify({ type: "subscribe", itemId: trackId }));
				return;
			}
			if (msg.type === "chunk" && typeof msg.chunkIndex === "number") {
				if (typeof msg.progress === "number") karaokeProgress.value = msg.progress;
				const startSec = typeof msg.startSeconds === "number" ? msg.startSeconds : msg.chunkIndex * chunkDuration;
				void handleChunkReady(msg.chunkIndex, startSec, msg.durationSeconds);
				return;
			}
			if (msg.type === "status") {
				if (typeof msg.progress === "number") karaokeProgress.value = msg.progress;
				if (Array.isArray(msg.chunksReady)) {
					for (const idx of msg.chunksReady) {
						void handleChunkReady(idx, idx * (msg.chunkDurationSeconds ?? chunkDuration), msg.durationSeconds);
					}
				}
				if (msg.status === "ready") {
					ws.close();
					if (karaokeSocket === ws) karaokeSocket = null;
					karaokeProgress.value = 100;
					if (!enteredProgressive && !graph.progressiveActive) {
						void enterReadyKaraoke(trackId, gen);
					} else {
						karaokeState.value = "ready";
					}
				} else if (msg.status === "failed") {
					ws.close();
					if (karaokeSocket === ws) karaokeSocket = null;
					if (!enteredProgressive) {
						karaokeState.value = "error";
						karaokeError.value = msg.error ?? "Vocal separation failed";
					}
				}
			}
		};

		ws.onerror = () => {
			if (gen === karaokeGeneration && karaokeSocket === ws && karaokeState.value === "preparing" && !enteredProgressive) {
				karaokeState.value = "error";
				karaokeError.value = "Lost connection to Karaoke live updates";
			}
		};
	}

	function toggleKaraoke() {
		karaokeEnabled.value = !karaokeEnabled.value;
		if (karaokeEnabled.value) {
			if (current.value) void activateKaraokeForTrack(current.value.id);
			return;
		}
		cancelKaraokePrep();
		const resumeAt = playbackPosition();
		const wasPlaying = isPlaying.value;
		graph.exitKaraokeMode(resumeAt, wasPlaying);
		karaokeState.value = "idle";
		karaokeProgress.value = 0;
		karaokeError.value = null;
	}

	function setVocalVolume(value: number) {
		const clamped = Math.max(0, Math.min(1, value));
		vocalVolume.value = clamped;
		graph.setVocalVolume(clamped);
		try {
			localStorage.setItem(KARAOKE_VOCAL_VOLUME_KEY, String(clamped));
		} catch {
			// Ignore storage errors.
		}
	}

	function attachKaraokeListeners() {
		const { instrumental } = graph.getKaraokeElements();
		if (!instrumental) return;
		instrumental.addEventListener("play", () => {
			if (!graph.karaokeActive) return;
			isPlaying.value = true;
			const track = current.value;
			if (track) reportPlaying(track.id);
			if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
				registerMediaSessionHandlers();
				navigator.mediaSession.playbackState = "playing";
			}
			updatePositionState();
		});
		instrumental.addEventListener("pause", () => {
			if (!graph.karaokeActive) return;
			isPlaying.value = false;
			reportStopped();
			scheduleStateSync();
			if (typeof navigator !== "undefined" && "mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
		});
		instrumental.addEventListener("timeupdate", () => {
			if (!graph.karaokeActive) return;
			graph.syncKaraokeDrift();
			if (seekTimer === undefined) currentTime.value = instrumental.currentTime || 0;
		});
		instrumental.addEventListener("durationchange", () => {
			if (!graph.karaokeActive) return;
			syncDuration();
			updatePositionState();
		});
		instrumental.addEventListener("seeked", () => {
			if (graph.karaokeActive) updatePositionState();
		});
		instrumental.addEventListener("ended", () => {
			if (!graph.karaokeActive) return;
			reportStopped();
			webhookPlayback.stop(currentTime.value);
			void next(true);
		});
	}

	attachDeckListeners("A");
	attachDeckListeners("B");
	attachKaraokeListeners();
	registerMediaSessionHandlers();

	if (typeof window !== "undefined" && getAccessToken()) {
		void catchError(getPreferences()).then(([err, prefs]) => {
			const rawSettings = (prefs as Record<string, unknown> | undefined)?.musicSettings;
			if (!err && rawSettings && typeof rawSettings === "object") {
				musicSettings.value = {
					...DEFAULT_MUSIC_SETTINGS,
					...(rawSettings as Partial<MusicAudioSettings>),
				};
				try {
					localStorage.setItem(MUSIC_SETTINGS_KEY, JSON.stringify(musicSettings.value));
				} catch {
					// Ignore storage errors.
				}
				applyAudioProcessing();
			}
		});
	}

	registerSessionReset(() => {
		inMusicParty = false;
		partyControlHandler = undefined;
		stop();
	});

	return {
		queue,
		current,
		position,
		isPlaying,
		isLoading,
		currentTime,
		duration,
		audioEngine,
		activeDeck,
		audioBitrate,
		nativeNavigationArtworkUri,
		volume,
		playbackRate,
		shuffle,
		repeat,
		error,
		lyrics,
		lyricsLoading,
		lyricsOpen,
		hasNext,
		musicSettings,
		sleepTimerMode,
		sleepTimerRemaining,
		karaokeEnabled,
		karaokeState,
		karaokeProgress,
		karaokeError,
		vocalVolume,
		graph,
		toggleKaraoke,
		setVocalVolume,
		playQueue,
		playNext,
		addToQueue,
		removeFromQueue,
		moveQueueItem,
		clearQueue,
		saveQueueAsPlaylist,
		startRadio,
		hydrateQueueFromServer,
		next,
		previous,
		toggle,
		seek,
		setVolume,
		setPlaybackRate,
		updateMusicSettings,
		setSleepTimer,
		clearSleepTimer,
		setAudioBitrate,
		toggleShuffle,
		cycleRepeat,
		stop,
		applyRemoteCommand,
		applyPartyPlayback,
		correctPartyDrift,
		setPartyControlHandler,
		setMusicPartyActive,
		refreshPlayback,
	};
});
