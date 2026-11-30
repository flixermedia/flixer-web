import { defineStore } from "pinia";
import { readonly, ref } from "vue";

/** Tracks browser online/offline connectivity. */
export const useOnlineStatusStore = defineStore("onlineStatus", () => {
	const isOnline = ref(typeof navigator !== "undefined" ? navigator.onLine : true);

	if (typeof window !== "undefined") {
		window.addEventListener("online", () => {
			isOnline.value = true;
		});
		window.addEventListener("offline", () => {
			isOnline.value = false;
		});
	}

	return { isOnline: readonly(isOnline) };
});
