import { storeToRefs } from "pinia";
import type { PluginPageEntry } from "../api";
import { ensurePinia } from "../stores/pinia";
import { usePluginPagesStore } from "../stores/pluginPages";

/** Re-reads the plugin pages; call after plugins are enabled, disabled, installed or uninstalled. */
export function refreshPluginPages(): Promise<void> {
	return usePluginPagesStore(ensurePinia()).refresh();
}

export function clearPluginPages() {
	usePluginPagesStore(ensurePinia()).clear();
}

/** Pages that belong in the main navigation for the current user. */
export function usePluginPages() {
	const store = usePluginPagesStore(ensurePinia());
	const { pages, mainPages } = storeToRefs(store);
	return { pages, mainPages, load: store.load, refresh: store.refresh };
}

export function pagePath(page: Pick<PluginPageEntry, "pluginId" | "id">): string {
	return `/plugins/${encodeURIComponent(page.pluginId)}/${encodeURIComponent(page.id)}`;
}
