import DOMPurify from "dompurify";
import { marked } from "marked";
import { ADMIN_TAB_IDS, pagesOf, type AdminPageId } from "./adminNav";

const rawDocs = import.meta.glob("../../../docs/admin/*.md", {
	query: "?raw",
	import: "default",
	eager: true,
}) as Record<string, string>;

const DOCS_BY_ID: Record<string, string> = {};
for (const [filePath, content] of Object.entries(rawDocs)) {
	const match = /\/([^/]+)\.md$/.exec(filePath);
	if (match?.[1]) {
		DOCS_BY_ID[match[1]] = content;
	}
}

export const ADMIN_DOC_IDS: readonly AdminPageId[] = ADMIN_TAB_IDS.flatMap((tab) => [...pagesOf(tab)]);

export function normalizeAdminDocId(pageId: string): string {
	if (Object.prototype.hasOwnProperty.call(DOCS_BY_ID, pageId)) return pageId;
	return pageId.replace(/-([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

export function getAdminDocMarkdown(pageId: string): string | null {
	const key = normalizeAdminDocId(pageId);
	return Object.prototype.hasOwnProperty.call(DOCS_BY_ID, key) ? DOCS_BY_ID[key] : null;
}

export function hasAdminDoc(pageId: string): boolean {
	return getAdminDocMarkdown(pageId) !== null;
}

export function renderAdminDocHtml(markdown: string): string {
	const parsed = marked.parse(markdown, { async: false }) as string;
	const withExternalTargets = parsed.replace(/<a\s+href="(https?:\/\/[^"]+)"/g, '<a target="_blank" rel="noopener noreferrer" href="$1"');
	return DOMPurify.sanitize(withExternalTargets, { ADD_ATTR: ["target", "rel"] });
}
