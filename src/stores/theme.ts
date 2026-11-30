import { defineStore } from "pinia";
import { ref } from "vue";

export type ThemePreference = "dark" | "light" | "auto";

export const THEME_STORAGE_KEY = "flixer.theme";
export const THEME_OPTIONS: ThemePreference[] = ["dark", "light", "auto"];
const THEME_COLORS = { dark: "#080811", light: "#f5f4fa" };

function readStored(): ThemePreference | null {
	try {
		const stored = localStorage.getItem(THEME_STORAGE_KEY);
		return stored === "light" || stored === "auto" || stored === "dark" ? stored : null;
	} catch {
		return null;
	}
}

/** Shared light/dark/auto theme preference and document palette state. */
export const useThemeStore = defineStore("theme", () => {
	let hasChoice = readStored() !== null;
	const preference = ref<ThemePreference>(readStored() ?? "dark");
	/** Whether the interface is currently drawn in its light palette. */
	const isLight = ref(false);
	const systemQuery =
		typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;
	let listening = false;

	function apply() {
		const light = preference.value === "light" || (preference.value === "auto" && systemQuery?.matches === true);
		isLight.value = light;
		if (typeof document === "undefined") return;
		const root = document.documentElement;
		root.classList.toggle("light", light);
		const scheme = light ? "light" : "dark";
		document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", scheme);
		document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[scheme]);
	}

	function setChromeColors(colors: { dark: string; light: string }) {
		THEME_COLORS.dark = colors.dark;
		THEME_COLORS.light = colors.light;
		apply();
	}

	function setDefaultMode(mode: ThemePreference) {
		if (hasChoice) return;
		preference.value = mode;
		apply();
	}

	function init() {
		apply();
		if (!listening && systemQuery) {
			listening = true;
			systemQuery.addEventListener("change", apply);
		}
	}

	function setTheme(value: ThemePreference) {
		preference.value = value;
		hasChoice = true;
		try {
			localStorage.setItem(THEME_STORAGE_KEY, value);
		} catch {
			// Storage can be unavailable (private mode); the choice still applies for this session.
		}
		apply();
	}

	return {
		preference,
		isLight,
		setTheme,
		setChromeColors,
		setDefaultMode,
		init,
	};
});
