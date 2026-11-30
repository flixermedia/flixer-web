import { storeToRefs } from "pinia";
import { defaultNotificationPreferences, useNotificationPreferencesStore } from "../stores/notificationPreferences";
import { ensurePinia } from "../stores/pinia";

export { defaultNotificationPreferences };

export function useNotificationPreferences() {
	const store = useNotificationPreferencesStore(ensurePinia());
	const { preferences, loaded, loading, saving } = storeToRefs(store);

	return {
		preferences,
		loaded,
		loading,
		saving,
		load: store.load,
		save: store.save,
		setFlag: store.setFlag,
		setCategory: store.setCategory,
	};
}
