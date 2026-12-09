import type { AudioAnalysis } from "../api/music";

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
export type EqBandGains = [number, number, number, number, number, number, number, number, number, number];
export type NormalizationMode = "off" | "track" | "album";

export interface EqPreset {
	id: string;
	label: string;
	gains: EqBandGains;
}

export const EQ_PRESETS: EqPreset[] = [
	{ id: "flat", label: "Flat", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
	{ id: "bass_boost", label: "Bass Boost", gains: [6, 5, 4, 2, 1, 0, 0, 0, 1, 2] },
	{ id: "rock", label: "Rock", gains: [4, 3, 2, 0, -1, 0, 2, 3, 4, 4] },
	{ id: "pop", label: "Pop", gains: [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2] },
	{ id: "jazz", label: "Jazz", gains: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3] },
	{ id: "classical", label: "Classical", gains: [4, 3, 2, 0, -1, -1, 0, 2, 3, 4] },
	{ id: "vocal", label: "Vocal", gains: [-2, -2, -1, 1, 4, 4, 3, 1, 0, -1] },
	{ id: "electronic", label: "Electronic", gains: [5, 4, 1, 0, -2, 1, 0, 2, 4, 5] },
	{ id: "late_night", label: "Late Night", gains: [3, 2, 0, 1, 2, 2, 1, 0, -1, -2] },
];

export interface MusicAudioSettings {
	eqEnabled: boolean;
	eqPreset: string;
	eqBands: EqBandGains;
	crossfadeSeconds: number;
	gaplessEnabled: boolean;
	normalizationMode: NormalizationMode;
	preampDb: number;
	autoplayRadio: boolean;
}

export const DEFAULT_MUSIC_SETTINGS: MusicAudioSettings = {
	eqEnabled: false,
	eqPreset: "flat",
	eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
	crossfadeSeconds: 0,
	gaplessEnabled: true,
	normalizationMode: "off",
	preampDb: 0,
	autoplayRadio: false,
};

/** Computes the linear gain multiplier for ReplayGain / LUFS normalization + preamp, clamped against clipping. */
export function computeNormalizationGain(analysis: AudioAnalysis | undefined, mode: NormalizationMode, preampDb: number): number {
	const clampedPreamp = Math.max(-6, Math.min(6, preampDb));
	let gainDb = clampedPreamp;
	let peak = 1;

	if (mode !== "off" && analysis) {
		if (mode === "album" && analysis.albumGainDb !== undefined) {
			gainDb += analysis.albumGainDb;
			peak = analysis.albumPeak ?? analysis.trackPeak ?? 1;
		} else if (analysis.trackGainDb !== undefined) {
			gainDb += analysis.trackGainDb;
			peak = analysis.trackPeak ?? 1;
		} else if (analysis.lufs !== undefined) {
			// Target -14 LUFS integrated loudness.
			gainDb += -14 - analysis.lufs;
		}
	}

	const linear = Math.pow(10, gainDb / 20);
	if (peak > 0 && linear * peak > 1) {
		return Math.max(0.05, Math.min(2, 1 / peak));
	}
	return Math.max(0.05, Math.min(2.5, linear));
}

export type DeckId = "A" | "B";

export interface ProgressiveKaraokeCallbacks {
	onTimeUpdate?: (seconds: number) => void;
	onBuffering?: (buffering: boolean) => void;
	onPlayStateChange?: (playing: boolean) => void;
	onEnded?: () => void;
}

export interface DualDeckAudioGraph {
	readonly activeDeckId: DeckId;
	readonly webaudioActive: boolean;
	readonly karaokeActive: boolean;
	readonly progressiveActive: boolean;
	getDeckElement(id: DeckId): HTMLAudioElement | null;
	getKaraokeElements(): { vocals: HTMLAudioElement | null; instrumental: HTMLAudioElement | null };
	activeElement(): HTMLAudioElement | null;
	standbyElement(): HTMLAudioElement | null;
	swapDecks(crossfadeSeconds: number, normalizationGain?: number): void;
	applyEqualizer(enabled: boolean, bands: EqBandGains): void;
	applyNormalization(gain: number): void;
	setMasterVolume(volume: number): void;
	setVocalVolume(volume: number): void;
	enterKaraokeMode(vocalsUrl: string, instUrl: string, startTime: number, vocalVolume: number, playing: boolean, playbackRate?: number): Promise<boolean>;
	enterProgressiveKaraokeMode(
		startTime: number,
		totalDuration: number,
		vocalVolume: number,
		playing: boolean,
		playbackRate?: number,
		callbacks?: ProgressiveKaraokeCallbacks,
	): Promise<boolean>;
	pushKaraokeChunk(chunkIndex: number, startSeconds: number, vocalsBytes: ArrayBuffer, instBytes: ArrayBuffer): Promise<boolean>;
	hasProgressiveChunkAt(seconds: number): boolean;
	getProgressivePosition(): number;
	isProgressivePlaying(): boolean;
	playProgressive(): Promise<void>;
	pauseProgressive(): void;
	seekProgressive(seconds: number): boolean;
	setProgressivePlaybackRate(rate: number): void;
	exitKaraokeMode(resumeNormalAt?: number, playing?: boolean): void;
	playKaraoke(): Promise<void>;
	pauseKaraoke(): void;
	seekKaraoke(seconds: number): void;
	setKaraokePlaybackRate(rate: number): void;
	syncKaraokeDrift(): void;
	resumeContext(): Promise<void>;
	getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean;
	getWaveformData(target: Uint8Array<ArrayBuffer>): boolean;
	analyserBinCount(): number;
}

function createAudioEl(): HTMLAudioElement | null {
	if (typeof Audio === "undefined") return null;
	const el = new Audio();
	el.preload = "auto";
	el.crossOrigin = "anonymous";
	return el;
}

/** Creates a dual-deck Web Audio API graph with 10-band EQ, DynamicsCompressor limiter, and AnalyserNode. */
export function createDualDeckAudioGraph(): DualDeckAudioGraph {
	const deckA = createAudioEl();
	const deckB = createAudioEl();
	const karaokeVocalsEl = createAudioEl();
	const karaokeInstEl = createAudioEl();

	let activeDeckId: DeckId = "A";
	let ctx: AudioContext | null = null;
	let gainA: GainNode | null = null;
	let gainB: GainNode | null = null;
	let karaokeVocalGain: GainNode | null = null;
	let karaokeInstGain: GainNode | null = null;
	let filters: BiquadFilterNode[] = [];
	let compressor: DynamicsCompressorNode | null = null;
	let analyser: AnalyserNode | null = null;
	let masterGain: GainNode | null = null;
	let webaudioActive = false;
	let karaokeActive = false;
	let progressiveActive = false;
	let currentNormGain = 1;
	let currentVolume = 1;
	let currentVocalVolume = 0.15;
	let fallbackFadeTimer: ReturnType<typeof setInterval> | undefined;
	let eqEnabled = false;
	let eqBands: EqBandGains = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

	interface ProgressiveChunk {
		chunkIndex: number;
		startSeconds: number;
		duration: number;
		vocals: AudioBuffer;
		inst: AudioBuffer;
	}
	const progressiveChunks = new Map<number, ProgressiveChunk>();
	const activeSources = new Set<AudioBufferSourceNode>();
	const scheduledChunkIndices = new Set<number>();
	let progressivePlaying = false;
	let progressiveBuffering = false;
	let progressiveAnchorTrackTime = 0;
	let progressiveAnchorCtxTime = 0;
	let progressiveDuration = 0;
	let progressiveRate = 1;
	let progressiveCallbacks: ProgressiveKaraokeCallbacks = {};
	let progressiveTickTimer: ReturnType<typeof setInterval> | undefined;
	const CHUNK_SECONDS = 10;

	function ensureGraph(): boolean {
		if (webaudioActive) return true;
		if (!deckA || !deckB || typeof window === "undefined") return false;
		const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!AudioCtx) return false;
		try {
			ctx = new AudioCtx();
			const srcA = ctx.createMediaElementSource(deckA);
			const srcB = ctx.createMediaElementSource(deckB);
			gainA = ctx.createGain();
			gainB = ctx.createGain();
			gainA.gain.value = !karaokeActive && activeDeckId === "A" ? currentNormGain : 0;
			gainB.gain.value = !karaokeActive && activeDeckId === "B" ? currentNormGain : 0;

			karaokeVocalGain = ctx.createGain();
			karaokeInstGain = ctx.createGain();
			karaokeVocalGain.gain.value = karaokeActive || progressiveActive ? currentVocalVolume * currentNormGain : 0;
			karaokeInstGain.gain.value = karaokeActive || progressiveActive ? currentNormGain : 0;
			if (karaokeVocalsEl && karaokeInstEl) {
				const srcVocals = ctx.createMediaElementSource(karaokeVocalsEl);
				const srcInst = ctx.createMediaElementSource(karaokeInstEl);
				srcVocals.connect(karaokeVocalGain);
				srcInst.connect(karaokeInstGain);
			}

			filters = EQ_FREQUENCIES.map((freq, index) => {
				const filter = ctx!.createBiquadFilter();
				filter.type = index === 0 ? "lowshelf" : index === EQ_FREQUENCIES.length - 1 ? "highshelf" : "peaking";
				filter.frequency.value = freq;
				filter.Q.value = 1.4;
				filter.gain.value = eqEnabled ? eqBands[index] : 0;
				return filter;
			});

			compressor = ctx.createDynamicsCompressor();
			compressor.threshold.value = -1.5;
			compressor.knee.value = 6;
			compressor.ratio.value = 12;
			compressor.attack.value = 0.003;
			compressor.release.value = 0.15;

			analyser = ctx.createAnalyser();
			analyser.fftSize = 128;
			analyser.smoothingTimeConstant = 0.78;

			masterGain = ctx.createGain();
			masterGain.gain.value = currentVolume;

			srcA.connect(gainA);
			srcB.connect(gainB);
			gainA.connect(filters[0]);
			gainB.connect(filters[0]);
			karaokeVocalGain.connect(filters[0]);
			karaokeInstGain.connect(filters[0]);
			for (let i = 0; i < filters.length - 1; i++) {
				filters[i].connect(filters[i + 1]);
			}
			filters[filters.length - 1].connect(compressor);
			compressor.connect(analyser);
			analyser.connect(masterGain);
			masterGain.connect(ctx.destination);

			webaudioActive = true;
			return true;
		} catch {
			webaudioActive = false;
			return false;
		}
	}

	function activeElement() {
		if (karaokeActive && karaokeInstEl) return karaokeInstEl;
		return activeDeckId === "A" ? deckA : deckB;
	}

	function standbyElement() {
		return activeDeckId === "A" ? deckB : deckA;
	}

	function getDeckElement(id: DeckId) {
		return id === "A" ? deckA : deckB;
	}

	function getKaraokeElements() {
		return { vocals: karaokeVocalsEl, instrumental: karaokeInstEl };
	}

	async function resumeContext() {
		if (!ensureGraph() || !ctx) return;
		if (ctx.state === "suspended") {
			await ctx.resume().catch(() => undefined);
		}
	}

	function applyEqualizer(enabled: boolean, bands: EqBandGains) {
		eqEnabled = enabled;
		eqBands = [...bands] as EqBandGains;
		if (!webaudioActive || !ctx) return;
		const now = ctx.currentTime;
		filters.forEach((filter, idx) => {
			filter.gain.setTargetAtTime(enabled ? Math.max(-12, Math.min(12, bands[idx] ?? 0)) : 0, now, 0.02);
		});
	}

	function applyNormalization(gain: number) {
		currentNormGain = gain;
		if (!webaudioActive || !ctx) return;
		if (karaokeActive || progressiveActive) {
			karaokeInstGain?.gain.setTargetAtTime(gain, ctx.currentTime, 0.03);
			karaokeVocalGain?.gain.setTargetAtTime(currentVocalVolume * gain, ctx.currentTime, 0.03);
			return;
		}
		const activeGain = activeDeckId === "A" ? gainA : gainB;
		activeGain?.gain.setTargetAtTime(gain, ctx.currentTime, 0.03);
	}

	function setVocalVolume(volume: number) {
		currentVocalVolume = Math.max(0, Math.min(1, volume));
		const active = karaokeActive || progressiveActive;
		if (webaudioActive && ctx && karaokeVocalGain) {
			karaokeVocalGain.gain.setTargetAtTime(active ? currentVocalVolume * currentNormGain : 0, ctx.currentTime, 0.02);
		} else if (karaokeVocalsEl) {
			karaokeVocalsEl.volume = karaokeActive ? currentVocalVolume * currentVolume : 0;
		}
	}

	function waitForMediaReady(el: HTMLAudioElement): Promise<void> {
		if (el.readyState >= 1) return Promise.resolve();
		return new Promise((resolve, reject) => {
			const onReady = () => {
				cleanup();
				resolve();
			};
			const onError = () => {
				cleanup();
				reject(new Error("Failed to load karaoke stem."));
			};
			const timer = setTimeout(() => {
				cleanup();
				reject(new Error("Timed out loading karaoke stem."));
			}, 20_000);
			function cleanup() {
				clearTimeout(timer);
				el.removeEventListener("loadedmetadata", onReady);
				el.removeEventListener("canplay", onReady);
				el.removeEventListener("error", onError);
			}
			el.addEventListener("loadedmetadata", onReady, { once: true });
			el.addEventListener("canplay", onReady, { once: true });
			el.addEventListener("error", onError, { once: true });
		});
	}

	async function enterKaraokeMode(
		vocalsUrl: string,
		instUrl: string,
		startTime: number,
		vocalVolume: number,
		playing: boolean,
		playbackRate = 1,
	): Promise<boolean> {
		if (!karaokeVocalsEl || !karaokeInstEl) return false;
		await resumeContext();
		currentVocalVolume = Math.max(0, Math.min(1, vocalVolume));

		karaokeVocalsEl.src = vocalsUrl;
		karaokeInstEl.src = instUrl;
		karaokeVocalsEl.load();
		karaokeInstEl.load();

		await Promise.all([waitForMediaReady(karaokeVocalsEl), waitForMediaReady(karaokeInstEl)]);

		const seekTarget = Math.max(0, startTime);
		karaokeVocalsEl.currentTime = seekTarget;
		karaokeInstEl.currentTime = seekTarget;
		karaokeVocalsEl.defaultPlaybackRate = playbackRate;
		karaokeVocalsEl.playbackRate = playbackRate;
		karaokeVocalsEl.preservesPitch = true;
		karaokeInstEl.defaultPlaybackRate = playbackRate;
		karaokeInstEl.playbackRate = playbackRate;
		karaokeInstEl.preservesPitch = true;

		karaokeActive = true;

		if (webaudioActive && ctx && gainA && gainB && karaokeVocalGain && karaokeInstGain) {
			const now = ctx.currentTime;
			gainA.gain.setTargetAtTime(0, now, 0.02);
			gainB.gain.setTargetAtTime(0, now, 0.02);
			karaokeInstGain.gain.setTargetAtTime(currentNormGain, now, 0.02);
			karaokeVocalGain.gain.setTargetAtTime(currentVocalVolume * currentNormGain, now, 0.02);
			karaokeVocalsEl.volume = 1;
			karaokeInstEl.volume = 1;
		} else {
			karaokeInstEl.volume = currentVolume;
			karaokeVocalsEl.volume = currentVocalVolume * currentVolume;
		}

		deckA?.pause();
		deckB?.pause();

		if (playing) {
			await Promise.all([karaokeInstEl.play(), karaokeVocalsEl.play()]);
		}
		return true;
	}

	function stopProgressiveSources() {
		for (const src of activeSources) {
			try {
				src.stop();
				src.disconnect();
			} catch {
				// Already stopped.
			}
		}
		activeSources.clear();
		scheduledChunkIndices.clear();
	}

	function getProgressivePosition(): number {
		if (!progressiveActive) return 0;
		if (!progressivePlaying || progressiveBuffering || !ctx) return progressiveAnchorTrackTime;
		const elapsed = Math.max(0, (ctx.currentTime - progressiveAnchorCtxTime) * progressiveRate);
		const pos = progressiveAnchorTrackTime + elapsed;
		return progressiveDuration > 0 ? Math.min(progressiveDuration, pos) : pos;
	}

	function isProgressivePlaying(): boolean {
		return progressiveActive && progressivePlaying;
	}

	function hasProgressiveChunkAt(seconds: number): boolean {
		const idx = Math.max(0, Math.floor(seconds / CHUNK_SECONDS));
		return progressiveChunks.has(idx);
	}

	function scheduleProgressiveFrom(trackPos: number) {
		if (!progressiveActive || !ctx || !karaokeVocalGain || !karaokeInstGain) return;
		const currentIdx = Math.max(0, Math.floor(trackPos / CHUNK_SECONDS));
		const currentChunk = progressiveChunks.get(currentIdx);
		if (!currentChunk) {
			if (!progressiveBuffering) {
				progressiveAnchorTrackTime = trackPos;
				progressiveBuffering = true;
				stopProgressiveSources();
				progressiveCallbacks.onBuffering?.(true);
			}
			return;
		}

		if (progressiveBuffering) {
			progressiveBuffering = false;
			progressiveAnchorTrackTime = trackPos;
			progressiveAnchorCtxTime = ctx.currentTime;
			progressiveCallbacks.onBuffering?.(false);
		}

		// Schedule current chunk and any contiguous upcoming chunks already decoded.
		for (let idx = currentIdx; idx < currentIdx + 4; idx++) {
			if (scheduledChunkIndices.has(idx)) continue;
			const chunk = progressiveChunks.get(idx);
			if (!chunk) break;

			const offsetInChunk = Math.max(0, trackPos - chunk.startSeconds);
			if (offsetInChunk >= chunk.duration) {
				scheduledChunkIndices.add(idx);
				continue;
			}
			const delayTrack = Math.max(0, chunk.startSeconds - trackPos);
			const when = progressiveAnchorCtxTime + (chunk.startSeconds + offsetInChunk - progressiveAnchorTrackTime) / progressiveRate;

			const vSrc = ctx.createBufferSource();
			vSrc.buffer = chunk.vocals;
			vSrc.playbackRate.value = progressiveRate;
			vSrc.connect(karaokeVocalGain);

			const iSrc = ctx.createBufferSource();
			iSrc.buffer = chunk.inst;
			iSrc.playbackRate.value = progressiveRate;
			iSrc.connect(karaokeInstGain);

			const startAt = Math.max(ctx.currentTime, when);
			vSrc.start(startAt, offsetInChunk);
			iSrc.start(startAt, offsetInChunk);

			activeSources.add(vSrc);
			activeSources.add(iSrc);
			scheduledChunkIndices.add(idx);

			const cleanup = (src: AudioBufferSourceNode) => () => {
				activeSources.delete(src);
			};
			vSrc.onended = cleanup(vSrc);
			iSrc.onended = cleanup(iSrc);
			void delayTrack;
		}
	}

	async function enterProgressiveKaraokeMode(
		startTime: number,
		totalDuration: number,
		vocalVolume: number,
		playing: boolean,
		playbackRate = 1,
		callbacks: ProgressiveKaraokeCallbacks = {},
	): Promise<boolean> {
		await resumeContext();
		if (!webaudioActive || !ctx || !gainA || !gainB || !karaokeVocalGain || !karaokeInstGain) {
			return false;
		}
		stopProgressiveSources();
		if (progressiveTickTimer) {
			clearInterval(progressiveTickTimer);
			progressiveTickTimer = undefined;
		}

		karaokeActive = false;
		karaokeVocalsEl?.pause();
		karaokeInstEl?.pause();
		deckA?.pause();
		deckB?.pause();

		progressiveActive = true;
		progressiveDuration = totalDuration;
		progressiveRate = Math.max(0.5, Math.min(2, playbackRate));
		progressiveCallbacks = callbacks;
		progressiveAnchorTrackTime = Math.max(0, startTime);
		progressiveAnchorCtxTime = ctx.currentTime;
		progressivePlaying = playing;
		progressiveBuffering = false;
		currentVocalVolume = Math.max(0, Math.min(1, vocalVolume));

		const now = ctx.currentTime;
		gainA.gain.setTargetAtTime(0, now, 0.02);
		gainB.gain.setTargetAtTime(0, now, 0.02);
		karaokeInstGain.gain.setTargetAtTime(currentNormGain, now, 0.02);
		karaokeVocalGain.gain.setTargetAtTime(currentVocalVolume * currentNormGain, now, 0.02);

		if (progressivePlaying) {
			scheduleProgressiveFrom(progressiveAnchorTrackTime);
		}

		progressiveTickTimer = setInterval(() => {
			if (!progressiveActive) return;
			const pos = getProgressivePosition();
			progressiveCallbacks.onTimeUpdate?.(pos);
			if (progressivePlaying) {
				if (progressiveDuration > 0 && pos >= progressiveDuration - 0.05) {
					progressivePlaying = false;
					stopProgressiveSources();
					progressiveCallbacks.onEnded?.();
					return;
				}
				scheduleProgressiveFrom(pos);
			}
		}, 150);

		return true;
	}

	async function pushKaraokeChunk(
		chunkIndex: number,
		startSeconds: number,
		vocalsBytes: ArrayBuffer,
		instBytes: ArrayBuffer,
	): Promise<boolean> {
		await resumeContext();
		if (!ctx) return false;
		const [vocals, inst] = await Promise.all([
			ctx.decodeAudioData(vocalsBytes.slice(0)),
			ctx.decodeAudioData(instBytes.slice(0)),
		]);
		progressiveChunks.set(chunkIndex, {
			chunkIndex,
			startSeconds,
			duration: Math.min(vocals.duration, inst.duration),
			vocals,
			inst,
		});
		if (progressiveActive && progressivePlaying) {
			scheduleProgressiveFrom(getProgressivePosition());
		}
		return true;
	}

	async function playProgressive() {
		if (!progressiveActive || !ctx) return;
		await resumeContext();
		if (progressivePlaying) return;
		progressivePlaying = true;
		progressiveAnchorCtxTime = ctx.currentTime;
		scheduleProgressiveFrom(progressiveAnchorTrackTime);
		progressiveCallbacks.onPlayStateChange?.(true);
	}

	function pauseProgressive() {
		if (!progressiveActive || !progressivePlaying) return;
		progressiveAnchorTrackTime = getProgressivePosition();
		progressivePlaying = false;
		progressiveBuffering = false;
		stopProgressiveSources();
		progressiveCallbacks.onPlayStateChange?.(false);
	}

	function seekProgressive(seconds: number): boolean {
		if (!progressiveActive || !ctx) return false;
		const target = Math.max(0, progressiveDuration > 0 ? Math.min(progressiveDuration, seconds) : seconds);
		progressiveAnchorTrackTime = target;
		progressiveAnchorCtxTime = ctx.currentTime;
		stopProgressiveSources();
		progressiveBuffering = false;
		if (progressivePlaying) {
			scheduleProgressiveFrom(target);
		}
		return hasProgressiveChunkAt(target);
	}

	function setProgressivePlaybackRate(rate: number) {
		const clamped = Math.max(0.5, Math.min(2, rate));
		if (progressiveActive && ctx && progressivePlaying) {
			progressiveAnchorTrackTime = getProgressivePosition();
			progressiveAnchorCtxTime = ctx.currentTime;
			progressiveRate = clamped;
			stopProgressiveSources();
			scheduleProgressiveFrom(progressiveAnchorTrackTime);
		} else {
			progressiveRate = clamped;
		}
	}

	function exitKaraokeMode(resumeNormalAt?: number, playing = false) {
		const wasActive = karaokeActive || progressiveActive;
		karaokeActive = false;
		progressiveActive = false;
		progressivePlaying = false;
		progressiveBuffering = false;
		stopProgressiveSources();
		progressiveChunks.clear();
		if (progressiveTickTimer) {
			clearInterval(progressiveTickTimer);
			progressiveTickTimer = undefined;
		}
		if (!wasActive) return;

		karaokeVocalsEl?.pause();
		karaokeInstEl?.pause();
		if (karaokeVocalsEl) karaokeVocalsEl.removeAttribute("src");
		if (karaokeInstEl) karaokeInstEl.removeAttribute("src");

		if (webaudioActive && ctx && gainA && gainB && karaokeVocalGain && karaokeInstGain) {
			const now = ctx.currentTime;
			karaokeVocalGain.gain.setTargetAtTime(0, now, 0.015);
			karaokeInstGain.gain.setTargetAtTime(0, now, 0.015);
			gainA.gain.setTargetAtTime(activeDeckId === "A" ? currentNormGain : 0, now, 0.02);
			gainB.gain.setTargetAtTime(activeDeckId === "B" ? currentNormGain : 0, now, 0.02);
		}
		const normalEl = activeDeckId === "A" ? deckA : deckB;
		if (normalEl && resumeNormalAt !== undefined) {
			normalEl.currentTime = Math.max(0, resumeNormalAt);
			if (playing) void Promise.resolve(normalEl.play()).catch(() => undefined);
		}
	}

	async function playKaraoke() {
		if (!karaokeActive || !karaokeInstEl || !karaokeVocalsEl) return;
		await resumeContext();
		syncKaraokeDrift();
		await Promise.all([karaokeInstEl.play(), karaokeVocalsEl.play()]);
	}

	function pauseKaraoke() {
		karaokeInstEl?.pause();
		karaokeVocalsEl?.pause();
	}

	function seekKaraoke(seconds: number) {
		if (!karaokeInstEl || !karaokeVocalsEl) return;
		const target = Math.max(0, seconds);
		karaokeInstEl.currentTime = target;
		karaokeVocalsEl.currentTime = target;
	}

	function setKaraokePlaybackRate(rate: number) {
		for (const el of [karaokeInstEl, karaokeVocalsEl]) {
			if (!el) continue;
			el.defaultPlaybackRate = rate;
			el.playbackRate = rate;
			el.preservesPitch = true;
		}
	}

	function syncKaraokeDrift() {
		if (!karaokeActive || !karaokeInstEl || !karaokeVocalsEl) return;
		if (Math.abs(karaokeVocalsEl.currentTime - karaokeInstEl.currentTime) > 0.04) {
			karaokeVocalsEl.currentTime = karaokeInstEl.currentTime;
		}
	}

	function setMasterVolume(volume: number) {
		currentVolume = Math.max(0, Math.min(1, volume));
		if (masterGain && ctx && webaudioActive) {
			masterGain.gain.setTargetAtTime(currentVolume, ctx.currentTime, 0.015);
			if (deckA) deckA.volume = 1;
			if (deckB) deckB.volume = 1;
			if (karaokeVocalsEl) karaokeVocalsEl.volume = 1;
			if (karaokeInstEl) karaokeInstEl.volume = 1;
		} else {
			if (deckA) deckA.volume = currentVolume;
			if (deckB) deckB.volume = currentVolume;
			if (karaokeInstEl) karaokeInstEl.volume = currentVolume;
			if (karaokeVocalsEl) karaokeVocalsEl.volume = currentVocalVolume * currentVolume;
		}
	}

	function swapDecks(crossfadeSeconds: number, normalizationGain = currentNormGain) {
		const prevId = activeDeckId;
		const nextId: DeckId = prevId === "A" ? "B" : "A";
		activeDeckId = nextId;
		currentNormGain = normalizationGain;

		if (fallbackFadeTimer) {
			clearInterval(fallbackFadeTimer);
			fallbackFadeTimer = undefined;
		}

		if (webaudioActive && ctx && gainA && gainB) {
			const now = ctx.currentTime;
			const outgoing = prevId === "A" ? gainA : gainB;
			const incoming = nextId === "A" ? gainA : gainB;
			outgoing.gain.cancelScheduledValues(now);
			incoming.gain.cancelScheduledValues(now);

			if (crossfadeSeconds > 0.05) {
				outgoing.gain.setValueAtTime(outgoing.gain.value, now);
				outgoing.gain.linearRampToValueAtTime(0.0001, now + crossfadeSeconds);
				incoming.gain.setValueAtTime(0.0001, now);
				incoming.gain.linearRampToValueAtTime(normalizationGain, now + crossfadeSeconds);
			} else {
				outgoing.gain.setValueAtTime(0, now);
				incoming.gain.setValueAtTime(normalizationGain, now);
			}
			return;
		}

		// HTMLAudioElement volume fallback when Web Audio graph is inactive.
		const outgoingEl = getDeckElement(prevId);
		const incomingEl = getDeckElement(nextId);
		if (!outgoingEl || !incomingEl) return;
		if (crossfadeSeconds <= 0.05) {
			outgoingEl.volume = 0;
			incomingEl.volume = currentVolume;
			return;
		}
		const steps = Math.max(10, Math.round(crossfadeSeconds * 20));
		let step = 0;
		const startVol = outgoingEl.volume || currentVolume;
		incomingEl.volume = 0;
		fallbackFadeTimer = setInterval(() => {
			step++;
			const progress = Math.min(1, step / steps);
			outgoingEl.volume = Math.max(0, startVol * (1 - progress));
			incomingEl.volume = Math.min(currentVolume, currentVolume * progress);
			if (progress >= 1) {
				clearInterval(fallbackFadeTimer);
				fallbackFadeTimer = undefined;
			}
		}, (crossfadeSeconds * 1000) / steps);
	}

	function getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
		if (!analyser || !webaudioActive) return false;
		analyser.getByteFrequencyData(target);
		return true;
	}

	function getWaveformData(target: Uint8Array<ArrayBuffer>): boolean {
		if (!analyser || !webaudioActive) return false;
		analyser.getByteTimeDomainData(target);
		return true;
	}

	function analyserBinCount(): number {
		return analyser?.frequencyBinCount ?? 64;
	}

	return {
		get activeDeckId() {
			return activeDeckId;
		},
		get webaudioActive() {
			return webaudioActive;
		},
		get karaokeActive() {
			return karaokeActive;
		},
		get progressiveActive() {
			return progressiveActive;
		},
		getDeckElement,
		getKaraokeElements,
		activeElement,
		standbyElement,
		swapDecks,
		applyEqualizer,
		applyNormalization,
		setMasterVolume,
		setVocalVolume,
		enterKaraokeMode,
		enterProgressiveKaraokeMode,
		pushKaraokeChunk,
		hasProgressiveChunkAt,
		getProgressivePosition,
		isProgressivePlaying,
		playProgressive,
		pauseProgressive,
		seekProgressive,
		setProgressivePlaybackRate,
		exitKaraokeMode,
		playKaraoke,
		pauseKaraoke,
		seekKaraoke,
		setKaraokePlaybackRate,
		syncKaraokeDrift,
		resumeContext,
		getFrequencyData,
		getWaveformData,
		analyserBinCount,
	};
}
