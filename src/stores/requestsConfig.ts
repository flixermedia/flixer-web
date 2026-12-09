import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { getRequestsConfig, type RequestsConfig } from "../api";
import { catchError } from "../utils/catchError";
import { registerSessionReset } from "./pinia";

/** Shared media requests configuration for the signed-in session. */
export const useRequestsConfigStore = defineStore("requestsConfig", () => {
	const config = ref<RequestsConfig | null>(null);
	const loading = ref(false);
	const loaded = ref(false);
	let request: Promise<void> | null = null;

	function load(force = false): Promise<void> {
		if (!force && (config.value || loaded.value)) return Promise.resolve();
		request ??= (async () => {
			loading.value = true;
			try {
				const [error, value] = await catchError(getRequestsConfig());
				config.value = error ? null : value;
				loaded.value = true;
			} finally {
				loading.value = false;
				request = null;
			}
		})();
		return request;
	}

	function refresh(): Promise<void> {
		return load(true);
	}

	function reset() {
		config.value = null;
		loading.value = false;
		loaded.value = false;
		request = null;
	}

	registerSessionReset(reset);

	return {
		config,
		loading,
		enabled: computed(() => config.value?.enabled === true),
		load,
		refresh,
		reset,
	};
});
