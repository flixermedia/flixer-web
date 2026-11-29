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

export interface DualDeckAudioGraph {
	readonly activeDeckId: DeckId;
	readonly webaudioActive: boolean;
	getDeckElement(id: DeckId): HTMLAudioElement | null;
	activeElement(): HTMLAudioElement | null;
	standbyElement(): HTMLAudioElement | null;
	swapDecks(crossfadeSeconds: number, normalizationGain?: number): void;
	applyEqualizer(enabled: boolean, bands: EqBandGains): void;
	applyNormalization(gain: number): void;
	setMasterVolume(volume: number): void;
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

	let activeDeckId: DeckId = "A";
	let ctx: AudioContext | null = null;
	let gainA: GainNode | null = null;
	let gainB: GainNode | null = null;
	let filters: BiquadFilterNode[] = [];
	let compressor: DynamicsCompressorNode | null = null;
	let analyser: AnalyserNode | null = null;
	let masterGain: GainNode | null = null;
	let webaudioActive = false;
	let currentNormGain = 1;
	let currentVolume = 1;
	let fallbackFadeTimer: ReturnType<typeof setInterval> | undefined;
	let eqEnabled = false;
	let eqBands: EqBandGains = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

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
			gainA.gain.value = activeDeckId === "A" ? currentNormGain : 0;
			gainB.gain.value = activeDeckId === "B" ? currentNormGain : 0;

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
		return activeDeckId === "A" ? deckA : deckB;
	}

	function standbyElement() {
		return activeDeckId === "A" ? deckB : deckA;
	}

	function getDeckElement(id: DeckId) {
		return id === "A" ? deckA : deckB;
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
		const activeGain = activeDeckId === "A" ? gainA : gainB;
		activeGain?.gain.setTargetAtTime(gain, ctx.currentTime, 0.03);
	}

	function setMasterVolume(volume: number) {
		currentVolume = Math.max(0, Math.min(1, volume));
		if (masterGain && ctx && webaudioActive) {
			masterGain.gain.setTargetAtTime(currentVolume, ctx.currentTime, 0.015);
			if (deckA) deckA.volume = 1;
			if (deckB) deckB.volume = 1;
		} else {
			if (deckA) deckA.volume = currentVolume;
			if (deckB) deckB.volume = currentVolume;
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
		getDeckElement,
		activeElement,
		standbyElement,
		swapDecks,
		applyEqualizer,
		applyNormalization,
		setMasterVolume,
		resumeContext,
		getFrequencyData,
		getWaveformData,
		analyserBinCount,
	};
}
