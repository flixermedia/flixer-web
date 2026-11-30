import { storeToRefs } from "pinia";
import { useIssueReportsConfigStore } from "../stores/issueReportsConfig";
import { ensurePinia } from "../stores/pinia";

export function useIssueReportsConfig() {
	const store = useIssueReportsConfigStore(ensurePinia());
	const { config, enabled } = storeToRefs(store);

	return {
		config,
		enabled,
		load: store.load,
		refresh: store.refresh,
	};
}
