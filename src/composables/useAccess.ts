import { storeToRefs } from "pinia";
import { useAccessStore } from "../stores/access";
import { ensurePinia } from "../stores/pinia";

/** The signed-in user's viewing limits, shared across the app. */
export function useAccess() {
	const store = useAccessStore(ensurePinia());
	const { me, isUnlocked, canUnlock, hasLimits } = storeToRefs(store);

	return {
		me,
		refresh: store.refresh,
		load: store.load,
		requestUnlock: store.requestUnlock,
		relock: store.relock,
		isUnlocked,
		canUnlock,
		hasLimits,
	};
}
