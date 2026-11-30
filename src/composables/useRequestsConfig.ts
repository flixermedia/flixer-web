import { storeToRefs } from "pinia";
import { ensurePinia } from "../stores/pinia";
import { useRequestsConfigStore } from "../stores/requestsConfig";

export function useRequestsConfig() {
	const store = useRequestsConfigStore(ensurePinia());
	const { config, loading, enabled } = storeToRefs(store);

	return {
		config,
		loading,
		enabled,
		load: store.load,
		refresh: store.refresh,
	};
}
