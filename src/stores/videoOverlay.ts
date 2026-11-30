import { defineStore } from "pinia";
import { ref } from "vue";
import type { GuidePlaybackInfo } from "../api/guide";
import { registerSessionReset } from "./pinia";

export interface PlayingVideo {
	id: string;
	title: string;
	/** Where to begin, in seconds; omitted resumes from saved progress. */
	startAt?: number;
	autoplay?: boolean;
	livePlayback?: GuidePlaybackInfo;
	trailer?: { streamUrl: string };
	startMini?: boolean;
}

/** Shared video overlay state so the player outlives route changes. */
export const useVideoOverlayStore = defineStore("videoOverlay", () => {
	const playing = ref<PlayingVideo | null>(null);

	function play(target: PlayingVideo) {
		playing.value = target;
	}

	function close() {
		playing.value = null;
	}

	registerSessionReset(close);

	return { playing, play, close };
});
