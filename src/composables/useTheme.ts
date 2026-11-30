import { storeToRefs } from "pinia";
import { ensurePinia } from "../stores/pinia";
import { THEME_OPTIONS, THEME_STORAGE_KEY, useThemeStore, type ThemePreference } from "../stores/theme";

export { THEME_OPTIONS, THEME_STORAGE_KEY, type ThemePreference };

/** The active theme's backgrounds, used for the browser chrome colour. */
export function setThemeChromeColors(colors: { dark: string; light: string }) {
	useThemeStore(ensurePinia()).setChromeColors(colors);
}

/** The active theme's suggested mode; it only applies until the person picks a mode themselves. */
export function setThemeDefaultMode(mode: ThemePreference) {
	useThemeStore(ensurePinia()).setDefaultMode(mode);
}

/** Applies the saved theme and follows the system setting while the preference is "auto". */
export function initTheme() {
	useThemeStore(ensurePinia()).init();
}

export function useTheme() {
	const store = useThemeStore(ensurePinia());
	const { preference, isLight } = storeToRefs(store);
	return { preference, setTheme: store.setTheme, isLight };
}
