import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { getIssueReportConfiguration, type IssueReportConfiguration } from "../api";
import { catchError } from "../utils/catchError";
import { registerSessionReset } from "./pinia";

/** Shared issue-report configuration for the signed-in session. */
export const useIssueReportsConfigStore = defineStore("issueReportsConfig", () => {
	const config = ref<IssueReportConfiguration | null>(null);
	let request: Promise<void> | null = null;

	function load(force = false): Promise<void> {
		if (!force && config.value) return Promise.resolve();
		request ??= (async () => {
			try {
				const [error, value] = await catchError(getIssueReportConfiguration());
				config.value = error ? null : value;
			} finally {
				request = null;
			}
		})();
		return request;
	}

	function refresh(): Promise<void> {
		return load(true);
	}

	function reset() {
		config.value = null;
		request = null;
	}

	registerSessionReset(reset);

	return {
		config,
		enabled: computed(() => config.value?.enabled === true),
		load,
		refresh,
		reset,
	};
});
