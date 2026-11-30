import { storeToRefs } from "pinia";
import { ensurePinia } from "../stores/pinia";
import { useVideoQueueStore } from "../stores/videoQueue";

export function useVideoQueue() {
	const store = useVideoQueueStore(ensurePinia());
	const { items } = storeToRefs(store);
	return {
		items,
		load: store.load,
		add: store.add,
		remove: store.remove,
		reorder: store.reorder,
	};
}
