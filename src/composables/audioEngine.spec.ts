import { describe, expect, it } from "vitest";
import { computeNormalizationGain, EQ_FREQUENCIES, EQ_PRESETS } from "./audioEngine";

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
