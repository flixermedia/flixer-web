import { storeToRefs } from "pinia";
import type { LockState } from "../api";
import { ensurePinia } from "../stores/pinia";
import { usePaymentsStore } from "../stores/payments";

/** Asks which items are locked; requests from many cards on one page are sent together. */
export function requestLock(id: string) {
	usePaymentsStore(ensurePinia()).requestLock(id);
}

/** Looks every known item up again, for example after a purchase or when a rental has run out. */
export function refreshLocks() {
	usePaymentsStore(ensurePinia()).refreshLocks();
}

export function lockOf(id: string | undefined): LockState | undefined {
	return usePaymentsStore(ensurePinia()).lockOf(id);
}

/** Opens the offers for a locked item. Resolves true when the viewer bought, rented or subscribed. */
export function openOffers(itemId: string, title: string): Promise<boolean> {
	return usePaymentsStore(ensurePinia()).openOffers(itemId, title);
}

/** If an error is a 402 paywall, opens the offers for the item and resolves with whether the viewer unlocked it. Null for any other error. */
export function handlePaymentRequired(error: unknown, itemId: string, title: string): Promise<boolean | null> {
	return usePaymentsStore(ensurePinia()).handlePaymentRequired(error, itemId, title);
}

export function usePayments() {
	const store = usePaymentsStore(ensurePinia());
	const { status, active, activeStatus } = storeToRefs(store);

	return {
		status,
		active,
		activeStatus,
		load: store.load,
		openOffers: store.openOffers,
		handlePaymentRequired: store.handlePaymentRequired,
	};
}
