import { storeToRefs } from "pinia";
import { computed } from "vue";
import { DEFAULT_APP_NAME, useAppearanceStore } from "../stores/appearance";
import { ensurePinia } from "../stores/pinia";

export { DEFAULT_APP_NAME };

/** Call with the library of the page being viewed, and null when leaving it. */
export function setLibraryAccent(libraryId: string | null) {
	useAppearanceStore(ensurePinia()).setLibraryAccent(libraryId);
}

/** Call with a colour taken from the artwork being viewed, and null when leaving it. */
export function setArtworkAccent(color: string | null) {
	useAppearanceStore(ensurePinia()).setArtworkAccent(color);
}

export const artworkAccentEnabled = computed(() => useAppearanceStore(ensurePinia()).artworkAccentEnabled);

/** The product name as it should appear in text shown to people; used for page titles and translated strings. */
export function brandName(): string {
	return useAppearanceStore(ensurePinia()).brandName();
}

export async function refreshAppearance(): Promise<void> {
	return useAppearanceStore(ensurePinia()).refresh();
}

/** Applies the last known theme immediately, then keeps it in step with the server. */
export function initAppearance() {
	useAppearanceStore(ensurePinia()).init();
}

/** Takes over the person's saved theme choice after signing in. */
export function syncAppearanceFromAccount(themeId: string | undefined): void {
	useAppearanceStore(ensurePinia()).syncFromAccount(themeId);
}

export function useAppearance() {
	const store = useAppearanceStore(ensurePinia());
	const { activeTheme, appName, logoUrl, showName, loginLayout, liquidGlassEnabled, themes, userSelectionEnabled, userThemeId } = storeToRefs(store);

	return {
		activeTheme,
		appName,
		logoUrl,
		showName,
		loginLayout,
		liquidGlassEnabled,
		themes,
		userSelectionEnabled,
		userThemeId,
		/** Pass null to go back to the server's theme. */
		selectTheme: store.selectTheme,
	};
}
