import { readonly, ref } from "vue";
import { api } from "../api";
import { catchError } from "../utils/catchError";

export interface CompanionAvailabilityState {
	ai: boolean;
	fetcher: boolean;
}

const availability = ref<CompanionAvailabilityState>({
	ai: false,
	fetcher: false,
});
const loaded = ref(false);
let inflight: Promise<CompanionAvailabilityState> | null = null;
let initialized = false;

export async function refreshCompanions(): Promise<CompanionAvailabilityState> {
	if (inflight) return inflight;
	inflight = (async () => {
		const [err, res] = await catchError(
			api.get<{ companions?: Partial<CompanionAvailabilityState> }>("/setup/status", { timeout: 4000 }),
		);
		if (!err && res?.data?.companions) {
			availability.value = {
				ai: Boolean(res.data.companions.ai),
				fetcher: Boolean(res.data.companions.fetcher),
			};
			loaded.value = true;
		}
		return availability.value;
	})().finally(() => {
		inflight = null;
	});
	return inflight;
}

export function setCompanionAvailabilityForTest(next: Partial<CompanionAvailabilityState>): void {
	availability.value = { ...availability.value, ...next };
	loaded.value = true;
}

export function useCompanions() {
	if (!initialized && typeof window !== "undefined") {
		initialized = true;
		void refreshCompanions();
	}
	return {
		companions: readonly(availability),
		loaded: readonly(loaded),
		refresh: refreshCompanions,
	};
}
