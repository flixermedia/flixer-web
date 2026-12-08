import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";
import { useLiquidGlass } from "./useLiquidGlass";

const mockDestroy = vi.fn();
const mockUpdateConfig = vi.fn();
const mockConstructor = vi.fn();

vi.mock("quick-liquid/core", () => ({
	LiquidGlassEngine: class {
		constructor(el: HTMLElement, config: Record<string, unknown>) {
			mockConstructor(el, config);
		}
		updateConfig = mockUpdateConfig;
		destroy = mockDestroy;
	},
}));

describe("useLiquidGlass", () => {
	beforeEach(() => {
		const storage = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => storage.get(key) ?? null,
			setItem: (key: string, value: string) => {
				storage.set(key, value);
			},
			removeItem: (key: string) => {
				storage.delete(key);
			},
			clear: () => {
				storage.clear();
			},
		});
		setActivePinia(createPinia());
		mockConstructor.mockClear();
		mockUpdateConfig.mockClear();
		mockDestroy.mockClear();
		if (typeof globalThis.ResizeObserver === "undefined") {
			globalThis.ResizeObserver = class {
				observe() {}
				unobserve() {}
				disconnect() {}
			} as unknown as typeof ResizeObserver;
		}
		if (typeof globalThis.HTMLElement === "undefined") {
			globalThis.HTMLElement = class {} as unknown as typeof HTMLElement;
		}
		if (typeof globalThis.window === "undefined") {
			vi.stubGlobal("window", {});
		}
	});

	it("mounts LiquidGlassEngine by default, updates config reactively, and destroys on scope dispose", async () => {
		const el = ref<HTMLElement | null>({} as HTMLElement);
		const borderRadius = ref(12);
		const scope = effectScope();

		const result = scope.run(() => useLiquidGlass(el, () => ({ borderRadius: borderRadius.value })))!;
		await nextTick();

		expect(result.isActive.value).toBe(true);
		expect(mockConstructor).toHaveBeenCalledTimes(1);
		expect(mockConstructor.mock.calls[0][1]).toMatchObject({
			material: "regular",
			quality: "high",
			appearance: "dark",
			borderRadius: 12,
		});

		borderRadius.value = 0;
		await nextTick();
		expect(mockUpdateConfig).toHaveBeenCalledWith(expect.objectContaining({ borderRadius: 0 }));

		scope.stop();
		expect(mockDestroy).toHaveBeenCalledTimes(1);
	});

	it("stays inactive when admin disables liquidGlassEnabled", async () => {
		localStorage.setItem(
			"flixer.appearance",
			JSON.stringify({
				activeThemeId: "default",
				userSelectionEnabled: false,
				liquidGlassEnabled: false,
				themes: [],
			}),
		);
		setActivePinia(createPinia());

		const el = ref<HTMLElement | null>({} as HTMLElement);
		const scope = effectScope();
		const result = scope.run(() => useLiquidGlass(el, { enabled: true }))!;
		await nextTick();

		expect(result.isActive.value).toBe(false);
		expect(mockConstructor).not.toHaveBeenCalled();
		scope.stop();
	});

	it("stays inactive when local enabled option is false", async () => {
		const el = ref<HTMLElement | null>({} as HTMLElement);
		const scope = effectScope();
		const result = scope.run(() => useLiquidGlass(el, { enabled: false }))!;
		await nextTick();

		expect(result.isActive.value).toBe(false);
		expect(mockConstructor).not.toHaveBeenCalled();
		scope.stop();
	});
});
