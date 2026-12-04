import type { ComputedRef, InjectionKey } from "vue";

export interface AdminHelpContext {
	href: ComputedRef<string>;
	label: ComputedRef<string>;
	openPopup: () => void;
}

export const ADMIN_HELP_KEY: InjectionKey<AdminHelpContext> = Symbol("admin-help");
