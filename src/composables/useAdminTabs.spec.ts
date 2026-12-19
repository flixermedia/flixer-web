import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";
import { createSSRApp, defineComponent } from "vue";
import { renderToString } from "vue/server-renderer";
import en from "../locales/en.json";
import { setCompanionAvailabilityForTest } from "./useCompanions";
import { useAdminTabs } from "./useAdminTabs";

describe("useAdminTabs companion gating", () => {
	const i18n = createI18n({ legacy: false, locale: "en", messages: { en } });

	async function readTabs(): Promise<string[]> {
		let result: string[] = [];
		const app = createSSRApp(
			defineComponent({
				setup() {
					const tabs = useAdminTabs();
					result = tabs.value.map((t) => t.id);
					return () => null;
				},
			}),
		);
		app.use(i18n);
		await renderToString(app);
		return result;
	}

	it("hides ai and fetcher admin tabs when companions are unavailable", async () => {
		setCompanionAvailabilityForTest({ ai: false, fetcher: false });
		const ids = await readTabs();
		expect(ids).not.toContain("ai");
		expect(ids).not.toContain("fetcher");
	});

	it("shows ai and fetcher admin tabs when companions are available", async () => {
		setCompanionAvailabilityForTest({ ai: true, fetcher: true });
		const ids = await readTabs();
		expect(ids).toContain("ai");
		expect(ids).toContain("fetcher");
	});
});
