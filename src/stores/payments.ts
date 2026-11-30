import { openModal } from "@kolirt/vue-modal";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { checkLocks, getPaymentStatus, isPaymentRequired, type ActivePaymentStatus, type LockState, type PaymentStatus } from "../api";
import { registerSessionReset } from "./pinia";
import { onNotificationChange } from "../composables/useNotificationSocket";

const BATCH = 200;

/** Shared payment availability and item lock state. */
export const usePaymentsStore = defineStore("payments", () => {
	const status = ref<PaymentStatus | null>(null);
	const locks = ref<Record<string, LockState>>({});
	let loading: Promise<PaymentStatus> | null = null;
	const known = new Set<string>();
	const queued = new Set<string>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	let watching = false;

	/** Payments are off unless the server says otherwise; a server without payments or a failed request reads as off. */
	function load(force = false): Promise<PaymentStatus> {
		if (force) loading = null;
		loading ??= getPaymentStatus()
			.catch((): PaymentStatus => ({ enabled: false }))
			.then((result) => (status.value = result));
		return loading;
	}

	async function flushLocks() {
		timer = undefined;
		const ids = [...queued];
		queued.clear();
		if (ids.length === 0 || !(await load()).enabled) return;
		for (let start = 0; start < ids.length; start += BATCH) {
			const result = await checkLocks(ids.slice(start, start + BATCH)).catch(() => null);
			if (result?.enabled) locks.value = { ...locks.value, ...result.items };
		}
	}

	/** Another tab or device may have bought something: the server nudges open pages after a purchase, and a page returning to view re-reads too. */
	function watchForChanges() {
		if (watching || typeof window === "undefined") return;
		watching = true;
		onNotificationChange(() => refreshLocks());
		document.addEventListener("visibilitychange", () => {
			if (document.visibilityState === "visible") refreshLocks();
		});
	}

	/** Asks which items are locked; requests from many cards on one page are sent together. */
	function requestLock(id: string) {
		if (known.has(id)) return;
		watchForChanges();
		known.add(id);
		queued.add(id);
		timer ??= setTimeout(() => void flushLocks(), 40);
	}

	/** Looks every known item up again, for example after a purchase or when a rental has run out. */
	function refreshLocks() {
		for (const id of known) queued.add(id);
		timer ??= setTimeout(() => void flushLocks(), 0);
	}

	function lockOf(id: string | undefined): LockState | undefined {
		return id ? locks.value[id] : undefined;
	}

	/** Opens the offers for a locked item. Resolves true when the viewer bought, rented or subscribed. */
	async function openOffers(itemId: string, title: string): Promise<boolean> {
		if (!(await load()).enabled) return false;
		const { default: OffersModal } = await import("../components/payments/OffersModal.vue");
		const unlocked = (await openModal<boolean>(OffersModal, { props: { itemId, title } }).catch(() => false)) === true;
		if (unlocked) refreshLocks();
		return unlocked;
	}

	/** If an error is a 402 paywall, opens the offers for the item and resolves with whether the viewer unlocked it. Null for any other error. */
	async function handlePaymentRequired(error: unknown, itemId: string, title: string): Promise<boolean | null> {
		if (!isPaymentRequired(error)) return null;
		locks.value = { ...locks.value, [itemId]: { locked: true } };
		return openOffers(itemId, title);
	}

	function reset() {
		status.value = null;
		loading = null;
		locks.value = {};
		known.clear();
		queued.clear();
		if (timer) {
			clearTimeout(timer);
			timer = undefined;
		}
	}

	registerSessionReset(reset);

	return {
		status,
		locks,
		active: computed(() => status.value?.enabled === true),
		activeStatus: computed<ActivePaymentStatus | null>(() => (status.value?.enabled ? status.value : null)),
		load,
		requestLock,
		refreshLocks,
		lockOf,
		openOffers,
		handlePaymentRequired,
		reset,
	};
});
