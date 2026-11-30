import { storeToRefs } from "pinia";
import {
	useOfflineDownloadsStore,
	type DownloadQuality,
	type DownloadTaskState,
	type OfflineItemInput,
	type OfflineItemRecord,
	type OfflineMediaType,
	type OfflineSubtitleTrack,
} from "../stores/offlineDownloads";
import { ensurePinia } from "../stores/pinia";

export type { DownloadQuality, DownloadTaskState, OfflineItemInput, OfflineItemRecord, OfflineMediaType, OfflineSubtitleTrack };

export function useOfflineDownloads() {
	const store = useOfflineDownloadsStore(ensurePinia());
	void store.ensureInit();
	const { offlineItems, activeTasks, totalBytes } = storeToRefs(store);

	return {
		offlineItems,
		activeTasks,
		totalBytes,
		isDownloaded: store.isDownloaded,
		taskFor: store.taskFor,
		enqueueDownload: store.enqueueDownload,
		enqueueBatch: store.enqueueBatch,
		cancelDownload: store.cancelDownload,
		removeOfflineItem: store.removeOfflineItem,
		clearAllOffline: store.clearAllOffline,
		getOfflinePlaybackSource: store.getOfflinePlaybackSource,
		updateOfflineResume: store.updateOfflineResume,
	};
}
