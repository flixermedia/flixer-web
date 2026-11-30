import { storeToRefs } from "pinia";
import { useOfflineAudioStore, type OfflineTrackRecord } from "../stores/offlineAudio";
import { ensurePinia } from "../stores/pinia";

export type { OfflineTrackRecord };

export function useOfflineAudio() {
	const store = useOfflineAudioStore(ensurePinia());
	void store.ensureInit();
	const { offlineTracks, totalOfflineBytes } = storeToRefs(store);

	return {
		offlineTracks,
		totalOfflineBytes,
		isOffline: store.isOffline,
		downloadProgress: store.downloadProgress,
		downloadTrack: store.downloadTrack,
		removeOfflineTrack: store.removeOfflineTrack,
		getOfflineAudioSource: store.getOfflineAudioSource,
	};
}
