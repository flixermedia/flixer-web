import { computed, onScopeDispose, toValue, watch, type ComputedRef, type MaybeRefOrGetter, type Ref } from "vue";
import { LiquidGlassEngine, type LiquidGlassConfig } from "quick-liquid/core";
import { useAppearance } from "./useAppearance";
import { useThemeStore } from "../stores/theme";

export interface UseLiquidGlassOptions extends Partial<LiquidGlassConfig> {
	/** Local opt-out for states like transparent/minimal headers; still respects the admin appearance toggle. */
	enabled?: boolean;
}

/**
 * Mounts a `quick-liquid` refractive glass engine onto a dedicated surface element
 * when the admin liquid glass setting is enabled and the local surface opts in.
 */
export function useLiquidGlass(
	target: Ref<HTMLElement | null>,
	options: MaybeRefOrGetter<UseLiquidGlassOptions> = {},
): { isActive: ComputedRef<boolean> } {
	const { liquidGlassEnabled } = useAppearance();
	const themeStore = useThemeStore();
	let engine: LiquidGlassEngine | null = null;

	const resolvedOptions = computed(() => toValue(options));
	const isActive = computed(() => liquidGlassEnabled.value && resolvedOptions.value.enabled !== false);

	const engineConfig = computed<Partial<LiquidGlassConfig>>(() => {
		const { enabled: _enabled, ...rest } = resolvedOptions.value;
		return {
			material: "regular",
			quality: "high",
			appearance: themeStore.isLight ? "light" : "dark",
			bezelWidth: 12,
			thickness: 10,
			refractionStrength: 8,
			chromaticAberration: 0.06,
			edgeHighlight: 0.35,
			specularStrength: 0.1,
			fresnelPower: 3,
			...rest,
		};
	});

	function teardown() {
		if (!engine) return;
		try {
			engine.destroy();
		} catch {
			// Ignore teardown errors if the element was already detached.
		}
		engine = null;
	}

	function sync() {
		const el = target.value;
		if (!isActive.value || !el || typeof window === "undefined" || typeof ResizeObserver === "undefined") {
			teardown();
			return;
		}
		if (!engine) {
			try {
				engine = new LiquidGlassEngine(el, engineConfig.value);
			} catch {
				engine = null;
			}
			return;
		}
		try {
			engine.updateConfig(engineConfig.value);
		} catch {
			// Keep existing surface if config update fails in a constrained environment.
		}
	}

	watch([target, isActive, engineConfig], sync, { immediate: true, flush: "post" });
	onScopeDispose(teardown);

	return { isActive };
}
