import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";
import { getRadioTrackLyrics, listRadioStations, stationStreamUrl, type RadioNowPlaying, type RadioStationSummary } from "../api/radio";
import { getAccessToken } from "../api/client";
import { useWsTunnel } from "../composables/useWsTunnel";
import { parseLrc, type ParsedLyrics } from "../composables/lrc";
import { registerSessionReset } from "./pinia";

export const useRadioPlayerStore = defineStore("radioPlayer", () => {
	const stations = ref<RadioStationSummary[]>([]);
	const activeStationId = ref<string | null>(null);
	const isPlaying = ref(false);
	const isConnecting = ref(false);
	const volume = ref(0.85);
	const muted = ref(false);
	const error = ref<string | null>(null);
	const lyrics = ref<ParsedLyrics | null>(null);
	const lyricsLoading = ref(false);
	const elapsedSeconds = ref(0);

	const enabled = computed(() => stations.value.length > 0);
	const activeStation = computed(() => stations.value.find((s) => s.id === activeStationId.value) ?? stations.value[0] ?? null);
	const nowPlaying = computed<RadioNowPlaying>(() => {
		const st = activeStation.value;
		if (st) return st.nowPlaying;
		return {
			stationName: "Flixer Radio",
			stationTagline: "Your AI-Curated Music Station",
			isLive: false,
			listenerCount: 0,
			djSpeaking: false,
			djTranscript: null,
			djGenerator: null,
			startedAt: null,
			track: null,
		};
	});

	let audioEl: HTMLAudioElement | null = null;
	let unsubscribeRadio: (() => void) | null = null;
	let elapsedTimer: ReturnType<typeof setInterval> | null = null;
	let lastLyricsTrackId: string | null = null;

	function updateElapsed() {
		const started = nowPlaying.value.startedAt;
		if (!started || !isPlaying.value) {
			elapsedSeconds.value = 0;
			return;
		}
		const ms = Date.now() - new Date(started).getTime();
		elapsedSeconds.value = Math.max(0, ms / 1000);
	}

	function startElapsedTimer() {
		if (elapsedTimer) clearInterval(elapsedTimer);
		updateElapsed();
		elapsedTimer = setInterval(updateElapsed, 500);
	}

	function stopElapsedTimer() {
		if (elapsedTimer) {
			clearInterval(elapsedTimer);
			elapsedTimer = null;
		}
		elapsedSeconds.value = 0;
	}

	watch(
		() => nowPlaying.value.track?.id,
		async (trackId) => {
			if (!isPlaying.value && !isConnecting.value) return;
			if (!trackId) {
				lyrics.value = null;
				lastLyricsTrackId = null;
				return;
			}
			if (trackId === lastLyricsTrackId) return;
			lastLyricsTrackId = trackId;
			lyricsLoading.value = true;
			try {
				const raw = await getRadioTrackLyrics(trackId);
				if (lastLyricsTrackId === trackId) {
					lyrics.value = raw ? parseLrc(raw) : null;
				}
			} catch {
				if (lastLyricsTrackId === trackId) lyrics.value = null;
			} finally {
				if (lastLyricsTrackId === trackId) lyricsLoading.value = false;
			}
		},
	);

	function ensureAudio(): HTMLAudioElement {
		if (!audioEl) {
			audioEl = new Audio();
			audioEl.preload = "none";
			audioEl.volume = muted.value ? 0 : volume.value;
			audioEl.addEventListener("playing", () => {
				isConnecting.value = false;
				isPlaying.value = true;
				startElapsedTimer();
			});
			audioEl.addEventListener("error", () => {
				isConnecting.value = false;
				isPlaying.value = false;
				stopElapsedTimer();
				error.value = "Unable to connect to Flixer Radio stream.";
			});
		}
		return audioEl;
	}

	let pendingLiveRefresh = false;

	function applyStationState(np: RadioNowPlaying) {
		if (!np.stationId) return;
		const idx = stations.value.findIndex((s) => s.id === np.stationId);
		if (idx !== -1) {
			stations.value[idx] = { ...stations.value[idx], nowPlaying: np };
			if (!np.isLive && activeStationId.value === np.stationId && isPlaying.value) {
				stop();
			}
		} else if (np.isLive && !pendingLiveRefresh) {
			pendingLiveRefresh = true;
			void refreshStatus().finally(() => {
				pendingLiveRefresh = false;
			});
		}
	}

	function connectWs(): void {
		if (unsubscribeRadio || !getAccessToken()) return;
		unsubscribeRadio = useWsTunnel().subscribe("radio", (payload) => {
			const msg = payload as { type?: string; data?: RadioNowPlaying | RadioNowPlaying[]; state?: RadioNowPlaying[] } | undefined;
			if (!msg) return;
			if (msg.type === "now_playing" && msg.data && !Array.isArray(msg.data)) {
				applyStationState(msg.data);
			} else if ((msg.type === "stations_state" || msg.type === "state") && Array.isArray(msg.state ?? msg.data)) {
				for (const np of (msg.state ?? msg.data) as RadioNowPlaying[]) applyStationState(np);
			}
		});
	}

	function disconnectWs(): void {
		unsubscribeRadio?.();
		unsubscribeRadio = null;
	}

	async function refreshStatus(): Promise<void> {
		try {
			const res = await listRadioStations();
			stations.value = res.stations;
		} catch {
			stations.value = [];
		}
	}

	async function tuneIn(stationId?: string): Promise<void> {
		error.value = null;
		isConnecting.value = true;
		try {
			const res = await listRadioStations();
			stations.value = res.stations;
			const target = (stationId ? res.stations.find((s) => s.id === stationId) : null) ?? res.stations[0];
			if (!target || !res.streamToken) {
				isConnecting.value = false;
				error.value = "No enabled Flixer Radio stations available.";
				return;
			}
			activeStationId.value = target.id;
			lastLyricsTrackId = null;
			connectWs();
			const el = ensureAudio();
			el.src = stationStreamUrl(target.id, res.streamToken);
			el.volume = muted.value ? 0 : volume.value;
			await el.play();
		} catch (err) {
			isConnecting.value = false;
			isPlaying.value = false;
			stopElapsedTimer();
			error.value = err instanceof Error ? err.message : "Failed to start Flixer Radio.";
		}
	}

	function stop(): void {
		isConnecting.value = false;
		isPlaying.value = false;
		stopElapsedTimer();
		lyrics.value = null;
		lastLyricsTrackId = null;
		if (audioEl) {
			audioEl.pause();
			audioEl.removeAttribute("src");
			audioEl.load();
		}
		disconnectWs();
	}

	function setVolume(next: number): void {
		volume.value = Math.min(1, Math.max(0, next));
		if (audioEl) {
			audioEl.volume = muted.value ? 0 : volume.value;
		}
	}

	function toggleMute(): void {
		muted.value = !muted.value;
		if (audioEl) {
			audioEl.volume = muted.value ? 0 : volume.value;
		}
	}

	registerSessionReset(() => {
		stop();
		stations.value = [];
		activeStationId.value = null;
	});

	return {
		stations,
		activeStationId,
		activeStation,
		enabled,
		isPlaying,
		isConnecting,
		volume,
		muted,
		error,
		nowPlaying,
		lyrics,
		lyricsLoading,
		elapsedSeconds,
		refreshStatus,
		tuneIn,
		stop,
		setVolume,
		toggleMute,
		connectWs,
		disconnectWs,
	};
});
