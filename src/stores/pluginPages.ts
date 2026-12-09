import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { listPluginPages, type PluginPageEntry } from "../api";
import { registerSessionReset } from "./pinia";
import { useProfileStore } from "./profile";

/** Plugin-contributed navigation pages for the current user. */
export const usePluginPagesStore = defineStore("pluginPages", () => {
	const pages = ref<PluginPageEntry[]>([]);
	const loaded = ref(false);
	let pending: Promise<void> | null = null;

	function load(force = false): Promise<void> {
		if (!force && loaded.value) return Promise.resolve();
		pending ??= listPluginPages()
			.then((result) => {
				pages.value = Array.isArray(result) ? result : [];
				loaded.value = true;
			})
			.catch(() => {
				if (pages.value.length) pages.value = [];
				loaded.value = true;
			})
			.finally(() => {
				pending = null;
			});
		return pending;
	}

	function refresh(): Promise<void> {
		return load(true);
	}

	function clear() {
		pages.value = [];
		loaded.value = false;
		pending = null;
	}

	const profileStore = useProfileStore();
	const mainPages = computed(() =>
		(pages.value ?? []).filter((page) => page.nav === "main" && (!page.adminOnly || profileStore.profile?.role === "admin")),
	);

	registerSessionReset(clear);

	return { pages, loaded, mainPages, load, refresh, clear };
});
