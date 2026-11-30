import { storeToRefs } from "pinia";
import { scrollToAdminItem, useAdminCommandPaletteStore } from "../stores/adminCommandPalette";
import { ensurePinia } from "../stores/pinia";

export { scrollToAdminItem };

export function isAdminCommandShortcut(event: KeyboardEvent): boolean {
	if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return false;
	return event.code === "Space" || event.key === " ";
}

export function useAdminCommandPalette() {
	const store = useAdminCommandPaletteStore(ensurePinia());
	const { isOpen, liveItems, isLoadingLive, recentIds } = storeToRefs(store);

	return {
		isOpen,
		liveItems,
		isLoadingLive,
		recentIds,
		open: store.open,
		close: store.close,
		toggle: store.toggle,
		loadLiveItems: store.loadLiveItems,
		executeCommand: store.executeCommand,
	};
}
