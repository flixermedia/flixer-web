import { defineStore } from "pinia";
import { ref } from "vue";

const STORAGE_KEY = "flixer.admin-sidebar-compact";

function readCompactPreference() {
	try {
		return localStorage.getItem(STORAGE_KEY) === "true";
	} catch {
		return false;
	}
}

/** Persisted compact preference for the admin sidebar. */
export const useAdminSidebarStore = defineStore("adminSidebar", () => {
	const compact = ref(readCompactPreference());

	function toggleCompact() {
		compact.value = !compact.value;
		try {
			localStorage.setItem(STORAGE_KEY, String(compact.value));
		} catch {
			// Keep the compact preference for this session if storage is unavailable.
		}
	}

	return { compact, toggleCompact };
});
