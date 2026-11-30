import { defineStore } from "pinia";
import { ref } from "vue";
import type { MailMessage, MailMessagePage } from "../api";
import { registerSessionReset } from "./pinia";

/** Shared mailbox list and reader state so combined views stay in sync. */
export const useMailboxStore = defineStore("mailbox", () => {
	const pageData = ref<MailMessagePage | null>(null);
	const active = ref<MailMessage | null>(null);
	const loading = ref(false);
	const readerLoading = ref(false);
	const error = ref("");
	const search = ref("");
	const unreadOnly = ref(false);
	const page = ref(1);
	const actionBusy = ref(false);

	function reset() {
		pageData.value = null;
		active.value = null;
		loading.value = false;
		readerLoading.value = false;
		error.value = "";
		search.value = "";
		unreadOnly.value = false;
		page.value = 1;
		actionBusy.value = false;
	}

	registerSessionReset(reset);

	return {
		pageData,
		active,
		loading,
		readerLoading,
		error,
		search,
		unreadOnly,
		page,
		actionBusy,
		reset,
	};
});
