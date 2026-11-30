import { defineStore } from "pinia";
import { ref } from "vue";
import { getProfile, type UserProfile } from "../api";
import { registerSessionReset } from "./pinia";

/** Shared signed-in user profile, kept in sync across header and settings. */
export const useProfileStore = defineStore("profile", () => {
	const profile = ref<UserProfile | null>(null);
	let pending: Promise<void> | null = null;

	function load(force = false): Promise<void> {
		if (!force && profile.value) {
			return Promise.resolve();
		}
		pending ??= getProfile()
			.then((result) => {
				profile.value = result;
			})
			.catch((error: unknown) => {
				console.error("[profile] failed to load", error);
			})
			.finally(() => {
				pending = null;
			});
		return pending;
	}

	function setProfile(next: UserProfile) {
		profile.value = next;
	}

	function clear() {
		profile.value = null;
		pending = null;
	}

	registerSessionReset(clear);

	return { profile, load, setProfile, clear };
});
