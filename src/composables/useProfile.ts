import axios from "axios";
import { storeToRefs } from "pinia";
import { i18n } from "../i18n";
import { ensurePinia } from "../stores/pinia";
import { useProfileStore } from "../stores/profile";

// Shared across components so the header and the settings page stay in sync.
export function useProfile() {
	const store = useProfileStore(ensurePinia());
	const { profile } = storeToRefs(store);

	return {
		profile,
		load: store.load,
		setProfile: store.setProfile,
		clear: store.clear,
	};
}

export function describeRequestError(error: unknown, fallback = i18n.global.t("errors.generic")): string {
	if (axios.isAxiosError<{ message?: string }>(error)) {
		if (!error.response) {
			return i18n.global.t("errors.network");
		}
		return error.response.data?.message || fallback;
	}
	return error instanceof Error && error.message ? error.message : fallback;
}
