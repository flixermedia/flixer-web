import { defineStore } from "pinia";
import { ref } from "vue";

/** Tracks whether the server/proxy has signaled an active update maintenance window. */
export const useMaintenanceModeStore = defineStore("maintenanceMode", () => {
	const maintenanceActive = ref(false);
	const maintenancePreview = ref(false);

	function enterMaintenance(preview = false) {
		maintenanceActive.value = true;
		maintenancePreview.value = preview;
	}

	function exitMaintenance() {
		maintenanceActive.value = false;
		maintenancePreview.value = false;
	}

	return {
		maintenanceActive,
		maintenancePreview,
		enterMaintenance,
		exitMaintenance,
	};
});
