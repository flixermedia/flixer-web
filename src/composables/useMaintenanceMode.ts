import { storeToRefs } from "pinia";
import { ensurePinia } from "../stores/pinia";
import { useMaintenanceModeStore } from "../stores/maintenanceMode";

/** Tracks whether the server/proxy has signaled an active update maintenance window. */
export function useMaintenanceMode() {
	const store = useMaintenanceModeStore(ensurePinia());
	const { maintenanceActive, maintenancePreview } = storeToRefs(store);

	return {
		maintenanceActive,
		maintenancePreview,
		enterMaintenance: store.enterMaintenance,
		exitMaintenance: store.exitMaintenance,
	};
}
