import { createPinia, getActivePinia, setActivePinia, type Pinia } from "pinia";

const sessionResetters = new Set<() => void>();

/** Registers a session-scoped store reset callback to run on sign-out. */
export function registerSessionReset(reset: () => void): void {
	sessionResetters.add(reset);
}

/** Resets all registered session-scoped Pinia stores. */
export function resetSessionStores(): void {
	for (const reset of sessionResetters) {
		reset();
	}
}

/** Creates a fresh Pinia instance for the app, Storybook, or unit tests. */
export function createAppPinia(): Pinia {
	return createPinia();
}

/** Returns the active Pinia instance, creating and activating one if needed outside Vue components. */
export function ensurePinia(): Pinia {
	const active = getActivePinia();
	if (active) return active;
	const fallback = createAppPinia();
	setActivePinia(fallback);
	return fallback;
}
