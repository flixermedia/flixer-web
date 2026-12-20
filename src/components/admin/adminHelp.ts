import type { ComputedRef, InjectionKey } from "vue";

export interface AdminHelpContext {
	href: ComputedRef<string>;
	label: ComputedRef<string>;
	openPopup: () => void;
}

export const ADMIN_HELP_KEY: InjectionKey<AdminHelpContext> = Symbol("admin-help");

export function toAdminDocSlug(pageId: string): string {
	return pageId.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

export function openAdminDocPopup(pageId: string): void {
	const slug = toAdminDocSlug(pageId);
	window.open(`/admin/docs/${encodeURIComponent(slug)}`, "_blank", "popup=yes,width=753,height=1189,noopener,noreferrer");
}
