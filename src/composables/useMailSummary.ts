import { storeToRefs } from "pinia";
import { useMailSummaryStore } from "../stores/mailSummary";
import { ensurePinia } from "../stores/pinia";

export function useMailSummary() {
	const store = useMailSummaryStore(ensurePinia());
	const { info } = storeToRefs(store);
	return { info, refresh: store.refresh };
}
