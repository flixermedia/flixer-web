import { storeToRefs } from "pinia";
import { useOnlineStatusStore } from "../stores/onlineStatus";
import { ensurePinia } from "../stores/pinia";

export function useOnlineStatus() {
	const store = useOnlineStatusStore(ensurePinia());
	const { isOnline } = storeToRefs(store);
	return { isOnline };
}
