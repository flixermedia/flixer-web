import { storeToRefs } from "pinia";
import { ensurePinia } from "../stores/pinia";
import { useUpdateOverlayStore, type ExtendedUpdateRun, type UpdateStepView } from "../stores/updateOverlay";

export type { ExtendedUpdateRun, UpdateStepView };

/** Shared state for the full-screen admin update overlay and development-mode update emulator. */
export function useUpdateOverlay() {
	const store = useUpdateOverlayStore(ensurePinia());
	const { overlayOpen, displayRun, isEmulated } = storeToRefs(store);

	return {
		overlayOpen,
		displayRun,
		isEmulated,
		syncRun: store.syncRun,
		resumeAdminUpdateIfRunning: store.resumeAdminUpdateIfRunning,
		openOverlay: store.openOverlay,
		closeOverlay: store.closeOverlay,
		startEmulation: store.startEmulation,
		startBackupEmulation: store.startBackupEmulation,
	};
}
