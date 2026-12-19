import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";
import { createSSRApp, defineComponent } from "vue";
import { renderToString } from "vue/server-renderer";
import en from "../locales/en.json";
import { setCompanionAvailabilityForTest } from "./useCompanions";
import { useAdminTabs } from "./useAdminTabs";

describe("useAdminTabs companion gating", () => {
	const i18n = createI18n({ legacy: false, locale: "en", messages: { en } });

	async function readTabs() {
		let result: Array<{ id: string; pages: Array<{ id: string }> }> = [];
		const app = createSSRApp(
			defineComponent({
				setup() {
					const tabs = useAdminTabs();
					result = tabs.value.map((t) => ({ id: t.id, pages: t.pages }));
					return () => null;
				},
			}),
		);
		app.use(i18n);
		await renderToString(app);
		return result;
	}

	it("hides ai tab and fetcher sub-pages under requests when companions are unavailable", async () => {
		setCompanionAvailabilityForTest({ ai: false, fetcher: false });
		const tabs = await readTabs();
		expect(tabs.map((t) => t.id)).not.toContain("ai");
		expect(tabs.map((t) => t.id)).not.toContain("fetcher");
		const reqTab = tabs.find((t) => t.id === "requests");
		expect(reqTab?.pages.map((p) => p.id)).toEqual(["requests"]);
	});

	it("shows ai tab and fetcher sub-pages under requests when companions are available", async () => {
		setCompanionAvailabilityForTest({ ai: true, fetcher: true });
		const tabs = await readTabs();
		expect(tabs.map((t) => t.id)).toContain("ai");
		const reqTab = tabs.find((t) => t.id === "requests");
		expect(reqTab?.pages.map((p) => p.id)).toEqual([
			"requests",
			"fetcherQueue",
			"fetcherIndexers",
			"fetcherHunting",
			"fetcherLibraries",
		]);
	});
});
