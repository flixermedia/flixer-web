import { storeToRefs } from "pinia";
import { ensurePinia } from "../stores/pinia";
import { useVideoOverlayStore, type PlayingVideo } from "../stores/videoOverlay";

export type { PlayingVideo };

export function useVideoOverlay() {
	const store = useVideoOverlayStore(ensurePinia());
	const { playing } = storeToRefs(store);

	return {
		playing,
		play: store.play,
		close: store.close,
	};
}
