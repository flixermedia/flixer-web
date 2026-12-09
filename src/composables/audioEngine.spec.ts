import { afterEach, describe, expect, it, vi } from "vitest";
import { computeNormalizationGain, createDualDeckAudioGraph, EQ_FREQUENCIES, EQ_PRESETS } from "./audioEngine";

describe("audioEngine", () => {
	it("defines 10 EQ frequencies and matching preset band counts", () => {
		expect(EQ_FREQUENCIES).toHaveLength(10);
		for (const preset of EQ_PRESETS) {
			expect(preset.gains).toHaveLength(10);
		}
	});

	it("computes ReplayGain linear multiplier and prevents peak clipping", () => {
		expect(computeNormalizationGain(undefined, "off", 0)).toBeCloseTo(1, 5);
		// -6 dB track gain ≈ 0.501 linear
		expect(computeNormalizationGain({ trackGainDb: -6, trackPeak: 0.9 }, "track", 0)).toBeCloseTo(0.501187, 3);
		// Positive gain (+6 dB => ~1.995) with peak 0.8 should clamp to 1 / 0.8 = 1.25
		expect(computeNormalizationGain({ trackGainDb: 6, trackPeak: 0.8 }, "track", 0)).toBeCloseTo(1.25, 3);
		// LUFS fallback (-14 target, -8 LUFS => -6 dB)
		expect(computeNormalizationGain({ lufs: -8 }, "track", 0)).toBeCloseTo(0.501187, 3);
	});
});

describe("DualDeckAudioGraph karaoke mode", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("synchronizes vocal and instrumental stems and updates vocal volume", async () => {
		class FakeAudio {
			src = "";
			preload = "";
			crossOrigin: string | null = null;
			currentTime = 0;
			volume = 1;
			playbackRate = 1;
			defaultPlaybackRate = 1;
			preservesPitch = true;
			readyState = 4;
			paused = true;
			play = vi.fn(async () => {
				this.paused = false;
			});
			pause = vi.fn(() => {
				this.paused = true;
			});
			load = vi.fn();
			removeAttribute = vi.fn((name: string) => {
				if (name === "src") this.src = "";
			});
			addEventListener = vi.fn();
			removeEventListener = vi.fn();
		}
		vi.stubGlobal("Audio", FakeAudio);

		const graph = createDualDeckAudioGraph();
		expect(graph.karaokeActive).toBe(false);

		const entered = await graph.enterKaraokeMode("/vocals.opus", "/inst.opus", 12.5, 0.25, true, 1.25);
		expect(entered).toBe(true);
		expect(graph.karaokeActive).toBe(true);

		const { vocals, instrumental } = graph.getKaraokeElements();
		expect(vocals?.currentTime).toBe(12.5);
		expect(instrumental?.currentTime).toBe(12.5);
		expect(vocals?.playbackRate).toBe(1.25);
		expect(vocals?.volume).toBeCloseTo(0.25, 5);
		expect(instrumental?.volume).toBeCloseTo(1, 5);

		graph.setVocalVolume(0);
		expect(vocals?.volume).toBe(0);

		graph.seekKaraoke(42);
		expect(vocals?.currentTime).toBe(42);
		expect(instrumental?.currentTime).toBe(42);

		if (vocals && instrumental) {
			vocals.currentTime = 42.2;
			graph.syncKaraokeDrift();
			expect(vocals.currentTime).toBe(42);
		}

		graph.exitKaraokeMode(42, false);
		expect(graph.karaokeActive).toBe(false);
		expect(vocals?.paused).toBe(true);
		expect(instrumental?.paused).toBe(true);
	});
});
