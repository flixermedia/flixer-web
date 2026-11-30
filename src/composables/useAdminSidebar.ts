import { storeToRefs } from "pinia";
import { useAdminSidebarStore } from "../stores/adminSidebar";
import { ensurePinia } from "../stores/pinia";

export function useAdminSidebar() {
	const store = useAdminSidebarStore(ensurePinia());
	const { compact } = storeToRefs(store);
	return { compact, toggleCompact: store.toggleCompact };
}
