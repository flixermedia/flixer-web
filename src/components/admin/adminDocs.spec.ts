import { describe, expect, it, vi } from "vitest";

vi.mock("dompurify", () => ({
	default: {
		sanitize: vi.fn((html: string) => html),
	},
}));

import DOMPurify from "dompurify";
import { ADMIN_DOC_IDS, getAdminDocMarkdown, hasAdminDoc, renderAdminDocHtml } from "./adminDocs";

describe("adminDocs", () => {
	it("provides a markdown document for every admin page", () => {
		expect(ADMIN_DOC_IDS.length).toBeGreaterThan(0);
		for (const pageId of ADMIN_DOC_IDS) {
			expect(hasAdminDoc(pageId), `Missing markdown doc for ${pageId}`).toBe(true);
			const content = getAdminDocMarkdown(pageId);
			expect(content).toBeTruthy();
			expect(content).toContain("## What it is");
			expect(content).toContain("## How to set it up");
		}
	});

	it("returns null for unknown doc pages", () => {
		expect(hasAdminDoc("nonExistentPage")).toBe(false);
		expect(getAdminDocMarkdown("nonExistentPage")).toBeNull();
	});

	it("renders markdown through DOMPurify and opens external links in a new tab", () => {
		const html = renderAdminDocHtml("# Hello\n\nVisit [Flixer](https://flixer.dev)");
		expect(html).toContain("<h1>Hello</h1>");
		expect(html).toContain('target="_blank"');
		expect(html).toContain('rel="noopener noreferrer"');
		expect(DOMPurify.sanitize).toHaveBeenCalledWith(expect.any(String), { ADD_ATTR: ["target", "rel"] });
	});
});
