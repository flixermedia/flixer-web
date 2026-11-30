import type { PermissionState } from "@capacitor/core";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { AUTH_TOKEN_CHANGED_EVENT, deleteNotification, getAccessToken, getNotificationConfig, getPushPublicKey, getPushStatus, listNotifications, markNotificationsRead, removePushSubscription, savePushSubscription, type AppNotification, type NotificationConfig } from "../api";
import { notify } from "../composables/notify";
import { i18n } from "../i18n";
import { checkNativeNotificationPermission, NATIVE_NOTIFICATIONS_ENABLED_KEY, newNotificationsSince, prepareNativeNotifications, requestNativeNotificationPermission, setNativeAppBadge, showNativeNotifications, supportsNativeLocalNotifications } from "../platform/nativeNotifications.ts";
import { isNativeApp } from "../platform/serverConnection";
import { catchError } from "../utils/catchError";
import { runOptimistic } from "../utils/optimistic";
import { ensurePinia, registerSessionReset } from "./pinia";

const MOUNT_FRESH_MS = 20_000;
let authListenerAttached = false;

function keyBytes(base64Url: string): Uint8Array<ArrayBuffer> {
	const padded = base64Url
		.replace(/-/g, "+")
		.replace(/_/g, "/")
		.padEnd(Math.ceil(base64Url.length / 4) * 4, "=");
	const raw = atob(padded);
	const bytes = new Uint8Array(new ArrayBuffer(raw.length));
	for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
	return bytes;
}

async function registration() {
	return navigator.serviceWorker.ready;
}

export const useNotificationsStore = defineStore("notifications", () => {
	const items = ref<AppNotification[]>([]);
	const unread = ref(0);
	const isLoading = ref(false);
	const pushEnabled = ref(false);
	const pushBusy = ref(false);
	const enabled = ref(true);
	const promptMode = ref<NotificationConfig["permissionPrompt"]>("button");
	let promptedThisSession = false;
	const permission = ref<NotificationPermission>(typeof Notification === "undefined" ? "denied" : Notification.permission);
	const nativeNotificationsSupported = supportsNativeLocalNotifications();
	const nativeNotificationsEnabled = ref(false);
	const nativeNotificationsBusy = ref(false);
	const nativeNotificationPermission = ref<PermissionState>("prompt");
	let observedNotificationIds = new Set<string>();
	let hasObservedNotifications = false;
	let badgeSyncQueue = Promise.resolve();
	let badgeSyncQueueCount: number | undefined;

	const pushSupported = !isNativeApp() && typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && typeof Notification !== "undefined";

	function syncNativeBadge(count: number, force = false) {
		if (!nativeNotificationsSupported || (!nativeNotificationsEnabled.value && !force)) return;
		if (badgeSyncQueueCount === count) return;
		badgeSyncQueueCount = count;
		badgeSyncQueue = badgeSyncQueue
			.then(() => setNativeAppBadge(count))
			.catch((error: unknown) => {
				if (badgeSyncQueueCount === count) badgeSyncQueueCount = undefined;
				console.error("[notifications] native app badge update failed", error);
			});
	}

	let configLoaded = false;
	async function loadConfig() {
		if (!getAccessToken() || configLoaded) return;
		const [error, config] = await catchError(getNotificationConfig());
		if (error) return; // Keep defaults.
		configLoaded = true;
		enabled.value = config.enabled;
		promptMode.value = config.permissionPrompt;
	}

	async function maybePromptOnLoad() {
		if (promptedThisSession || !enabled.value || promptMode.value !== "load" || !pushSupported) return;
		if (Notification.permission !== "default" || pushEnabled.value) return;
		promptedThisSession = true;
		await enablePush();
	}

	let lastRefreshAt = 0;
	let refreshing: Promise<void> | null = null;

	/** Used on mount: the header remounts on every page, so recent data is reused instead of refetched. */
	function refreshIfStale(): Promise<void> {
		if (Date.now() - lastRefreshAt < MOUNT_FRESH_MS) return Promise.resolve();
		return refresh();
	}

	function refresh(): Promise<void> {
		refreshing ??= doRefresh().finally(() => {
			refreshing = null;
		});
		return refreshing;
	}

	async function doRefresh() {
		if (!getAccessToken()) return;
		isLoading.value = true;
		try {
			const [error, result] = await catchError(listNotifications());
			if (error) return; // The bell just keeps its last known state.
			lastRefreshAt = Date.now();
			const newItems = hasObservedNotifications ? newNotificationsSince(observedNotificationIds, result.items) : [];
			observedNotificationIds = new Set(result.items.map((item) => item.id));
			hasObservedNotifications = true;
			items.value = result.items;
			unread.value = result.unread;
			syncNativeBadge(result.unread);
			if (nativeNotificationsEnabled.value && newItems.length > 0) {
				const [localError] = await catchError(showNativeNotifications(newItems));
				if (localError) {
					console.error("[notifications] native local notification delivery failed", localError);
					notify.error(i18n.global.t("notifications.localDeliveryError"));
				}
			}
		} finally {
			isLoading.value = false;
		}
	}

	async function refreshNativeNotificationState() {
		if (!nativeNotificationsSupported) return;
		let saved = false;
		try {
			saved = localStorage.getItem(NATIVE_NOTIFICATIONS_ENABLED_KEY) === "true";
		} catch (error) {
			console.error("[notifications] native notification preference could not be read", error);
		}
		const [permissionError, status] = await catchError(checkNativeNotificationPermission());
		if (permissionError) {
			console.error("[notifications] native notification permission could not be checked", permissionError);
			return;
		}
		nativeNotificationPermission.value = status.display;
		nativeNotificationsEnabled.value = saved && status.display === "granted";
		if (nativeNotificationsEnabled.value) syncNativeBadge(unread.value);
	}

	async function enableNativeNotifications(): Promise<boolean> {
		if (!nativeNotificationsSupported) return false;
		nativeNotificationsBusy.value = true;
		try {
			const [permissionError, status] = await catchError(requestNativeNotificationPermission());
			if (permissionError) {
				console.error("[notifications] native notification permission request failed", permissionError);
				notify.error(i18n.global.t("notifications.localPermissionError"));
				return false;
			}
			nativeNotificationPermission.value = status.display;
			if (status.display !== "granted") return false;
			const [setupError] = await catchError(prepareNativeNotifications());
			if (setupError) {
				console.error("[notifications] native notification channel setup failed", setupError);
				notify.error(i18n.global.t("notifications.localSetupError"));
				return false;
			}
			try {
				localStorage.setItem(NATIVE_NOTIFICATIONS_ENABLED_KEY, "true");
			} catch (error) {
				console.error("[notifications] native notification preference could not be saved", error);
				notify.error(i18n.global.t("notifications.localSetupError"));
				return false;
			}
			nativeNotificationsEnabled.value = true;
			syncNativeBadge(unread.value);
			return true;
		} finally {
			nativeNotificationsBusy.value = false;
		}
	}

	function disableNativeNotifications() {
		if (!nativeNotificationsSupported) return;
		syncNativeBadge(0, true);
		try {
			localStorage.setItem(NATIVE_NOTIFICATIONS_ENABLED_KEY, "false");
			nativeNotificationsEnabled.value = false;
		} catch (error) {
			console.error("[notifications] native notification preference could not be saved", error);
			notify.error(i18n.global.t("notifications.localSetupError"));
		}
	}

	async function refreshPushState() {
		if (!pushSupported || !getAccessToken()) return;
		permission.value = Notification.permission;
		const [registrationError, reg] = await catchError(registration());
		if (registrationError) {
			pushEnabled.value = false;
			return;
		}
		const [subscriptionError, subscription] = await catchError(Promise.resolve().then(() => reg.pushManager.getSubscription()));
		if (subscriptionError) {
			pushEnabled.value = false;
			return;
		}
		if (!subscription) {
			pushEnabled.value = false;
			return;
		}
		const [statusError, status] = await catchError(getPushStatus(subscription.endpoint));
		if (statusError) {
			pushEnabled.value = false;
			return;
		}
		pushEnabled.value = status;
	}

	async function enablePush(): Promise<boolean> {
		if (!pushSupported) return false;
		pushBusy.value = true;
		try {
			const [permissionError, result] = await catchError(Promise.resolve().then(() => Notification.requestPermission()));
			if (permissionError) return false;
			permission.value = result;
			if (result !== "granted") return false;
			const [registrationError, reg] = await catchError(registration());
			if (registrationError) return false;
			const [subscriptionError, existing] = await catchError(Promise.resolve().then(() => reg.pushManager.getSubscription()));
			if (subscriptionError) return false;
			let subscription = existing;
			if (!subscription) {
				const [keyError, publicKey] = await catchError(getPushPublicKey());
				if (keyError) return false;
				const [subscribeError, created] = await catchError(Promise.resolve().then(() => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })));
				if (subscribeError) return false;
				subscription = created;
			}
			let json: PushSubscriptionJSON;
			try {
				json = subscription.toJSON();
			} catch {
				return false;
			}
			if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return false;
			const [saveError] = await catchError(savePushSubscription({ endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } }));
			if (saveError) return false;
			pushEnabled.value = true;
			return true;
		} finally {
			pushBusy.value = false;
		}
	}

	async function disablePush() {
		if (!pushSupported) return;
		pushBusy.value = true;
		try {
			const [registrationError, reg] = await catchError(registration());
			if (registrationError) return;
			const [subscriptionError, subscription] = await catchError(Promise.resolve().then(() => reg.pushManager.getSubscription()));
			if (subscriptionError) return;
			if (subscription) {
				const [removeError] = await catchError(removePushSubscription(subscription.endpoint));
				if (removeError) return; // Leave the state as it was; the user can retry.
				const [unsubscribeError] = await catchError(Promise.resolve().then(() => subscription.unsubscribe()));
				if (unsubscribeError) return; // Leave the state as it was; the user can retry.
			}
			pushEnabled.value = false;
		} finally {
			pushBusy.value = false;
		}
	}

	async function markAllRead() {
		if (unread.value === 0) return;
		await runOptimistic({
			key: "notifications:markAllRead",
			apply: () => {
				const prevItems = items.value.map((item) => ({ ...item }));
				const prevUnread = unread.value;
				items.value = items.value.map((item) => ({ ...item, read: true }));
				unread.value = 0;
				syncNativeBadge(0);
				return { prevItems, prevUnread };
			},
			commit: () => markNotificationsRead(),
			rollback: ({ prevItems, prevUnread }) => {
				items.value = prevItems;
				unread.value = prevUnread;
				syncNativeBadge(prevUnread);
			},
		});
	}

	async function markRead(id: string) {
		const target = items.value.find((item) => item.id === id);
		if (!target || target.read) return;
		await runOptimistic({
			key: `notifications:read:${id}`,
			apply: () => {
				const prevUnread = unread.value;
				target.read = true;
				unread.value = Math.max(0, unread.value - 1);
				syncNativeBadge(unread.value);
				return prevUnread;
			},
			commit: () => markNotificationsRead([id]),
			rollback: (prevUnread) => {
				const current = items.value.find((item) => item.id === id);
				if (current) current.read = false;
				unread.value = prevUnread;
				syncNativeBadge(prevUnread);
			},
		});
	}

	async function dismiss(id: string) {
		await runOptimistic({
			key: `notifications:dismiss:${id}`,
			apply: () => {
				const index = items.value.findIndex((item) => item.id === id);
				const target = index >= 0 ? items.value[index] : undefined;
				const prevUnread = unread.value;
				items.value = items.value.filter((item) => item.id !== id);
				if (target && !target.read) unread.value = Math.max(0, unread.value - 1);
				syncNativeBadge(unread.value);
				return { index, target, prevUnread };
			},
			commit: () => deleteNotification(id),
			rollback: ({ index, target, prevUnread }) => {
				if (target && !items.value.some((item) => item.id === target.id)) {
					const next = [...items.value];
					next.splice(Math.min(Math.max(0, index), next.length), 0, target);
					items.value = next;
				}
				unread.value = prevUnread;
				syncNativeBadge(prevUnread);
			},
		});
	}

	function handleAuthTokenChanged() {
		configLoaded = false;
		lastRefreshAt = 0;
		if (getAccessToken()) void refresh();
		else if (nativeNotificationsEnabled.value) syncNativeBadge(0);
	}

	function reset() {
		items.value = [];
		unread.value = 0;
		isLoading.value = false;
		pushEnabled.value = false;
		pushBusy.value = false;
		enabled.value = true;
		promptMode.value = "button";
		promptedThisSession = false;
		configLoaded = false;
		lastRefreshAt = 0;
		refreshing = null;
		observedNotificationIds.clear();
		hasObservedNotifications = false;
		syncNativeBadge(0);
	}

	registerSessionReset(reset);

	if (typeof window !== "undefined" && !authListenerAttached) {
		authListenerAttached = true;
		window.addEventListener(AUTH_TOKEN_CHANGED_EVENT, () => {
			useNotificationsStore(ensurePinia()).handleAuthTokenChanged();
		});
	}

	return {
		items,
		unread,
		isLoading,
		hasUnread: computed(() => unread.value > 0),
		pushSupported,
		nativeNotificationsSupported,
		nativeNotificationsEnabled,
		nativeNotificationsBusy,
		nativeNotificationPermission,
		enabled,
		promptMode,
		loadConfig,
		maybePromptOnLoad,
		pushEnabled,
		pushBusy,
		permission,
		refresh,
		refreshIfStale,
		refreshPushState,
		refreshNativeNotificationState,
		enableNativeNotifications,
		disableNativeNotifications,
		enablePush,
		disablePush,
		markAllRead,
		markRead,
		dismiss,
		handleAuthTokenChanged,
		reset,
	};
});
