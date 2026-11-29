import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";

vi.mock("../api", () => ({
	buildAudioBitrateUrl: (url: string, bitrate: number) => `${url}?audioBitrate=${bitrate}`,
	buildStreamUrl: (url: string) => url,
	detectCompatProfile: () => "",
	fetchHomeImage: vi.fn().mockResolvedValue(new Blob(["img"])),
	getItemDownloadInfo: vi.fn().mockResolvedValue({
		playSessionId: "s1",
		mediaSource: { id: "m1", title: "Movie", container: "mp4", directPlay: true, mediaSourceId: "m1", streamUrl: "/streamer/stream/tok" },
		expiresAt: new Date().toISOString(),
		canDownload: true,
	}),
	getStreamInfo: vi.fn().mockResolvedValue({
		playMethod: "DirectPlay",
		source: { videoCodec: "h264", audioCodec: "aac", width: 1920, height: 1080, durationSeconds: 120 },
		availableHeights: [1080, 720, 480],
		mimeType: "video/mp4",
		directAllowed: true,
	}),
	getSubtitleTracks: vi.fn().mockResolvedValue([{ id: "sub-1", language: "en", label: "English" }]),
	getSubtitleText: vi.fn().mockResolvedValue("WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHello"),
	getTrackLyrics: vi.fn().mockResolvedValue(null),
	saveWatchProgress: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("axios", () => ({
	default: {
		get: vi.fn().mockResolvedValue({ data: new Blob(["video-bytes"], { type: "video/mp4" }) }),
		isCancel: vi.fn().mockReturnValue(false),
	},
}));

import { useOfflineDownloads } from "./useOfflineDownloads";

vi.stubGlobal(
	"fetch",
	vi.fn().mockResolvedValue(
		new Response(new TextEncoder().encode("video-bytes"), {
			status: 200,
			headers: { "Content-Type": "video/mp4", "Content-Length": "11" },
		}),
	),
);

describe("useOfflineDownloads", () => {
	it("downloads video, subtitles, and retrieves offline playback source", async () => {
		const dl = useOfflineDownloads();
		dl.enqueueDownload({ id: "m1", type: "movie", title: "Test Movie", year: 2025 }, 720);

		await vi.waitFor(() => expect(dl.isDownloaded("m1")).toBe(true), { timeout: 2000 });
		const source = await dl.getOfflinePlaybackSource("m1");
		expect(source).not.toBeNull();
		expect(source?.record.subtitles).toHaveLength(1);
		expect(source?.record.subtitles[0].vtt).toContain("WEBVTT");
		expect(source?.info.source.durationSeconds).toBe(120);
		source?.revoke?.();

		await dl.removeOfflineItem("m1");
		expect(dl.isDownloaded("m1")).toBe(false);
	});
});
