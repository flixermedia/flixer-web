import { storeToRefs } from "pinia";
import { useNotificationsStore } from "../stores/notifications";
import { ensurePinia } from "../stores/pinia";

export function useNotifications() {
	const store = useNotificationsStore(ensurePinia());
	const { items, unread, isLoading, hasUnread, nativeNotificationsEnabled, nativeNotificationsBusy, nativeNotificationPermission, enabled, promptMode, pushEnabled, pushBusy, permission } = storeToRefs(store);

	return {
		items,
		unread,
		isLoading,
		hasUnread,
		pushSupported: store.pushSupported,
		nativeNotificationsSupported: store.nativeNotificationsSupported,
		nativeNotificationsEnabled,
		nativeNotificationsBusy,
		nativeNotificationPermission,
		enabled,
		promptMode,
		loadConfig: store.loadConfig,
		maybePromptOnLoad: store.maybePromptOnLoad,
		pushEnabled,
		pushBusy,
		permission,
		refresh: store.refresh,
		refreshIfStale: store.refreshIfStale,
		refreshPushState: store.refreshPushState,
		refreshNativeNotificationState: store.refreshNativeNotificationState,
		enableNativeNotifications: store.enableNativeNotifications,
		disableNativeNotifications: store.disableNativeNotifications,
		enablePush: store.enablePush,
		disablePush: store.disablePush,
		markAllRead: store.markAllRead,
		markRead: store.markRead,
		dismiss: store.dismiss,
	};
}
