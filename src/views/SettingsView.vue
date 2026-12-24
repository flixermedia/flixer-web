<script setup lang="ts">
import { Button } from "@ui-sdk/vue/button";
import { Icon } from "@iconify/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import BillingSection from "../components/payments/BillingSection.vue";
import AppearanceSection from "../components/settings/AppearanceSection.vue";
import ChatEncryptionSection from "../components/settings/ChatEncryptionSection.vue";
import ConnectedAppsSection from "../components/settings/ConnectedAppsSection.vue";
import DefaultPlaybackOptionsSection from "../components/settings/DefaultPlaybackOptionsSection.vue";
import HomeContentSection from "../components/settings/HomeContentSection.vue";
import LanguageSection from "../components/settings/LanguageSection.vue";
import NotificationsSection from "../components/settings/NotificationsSection.vue";
import PrivacySection from "../components/settings/PrivacySection.vue";
import ProfileSection from "../components/settings/ProfileSection.vue";
import SecuritySection from "../components/settings/SecuritySection.vue";
import ServerSection from "../components/settings/ServerSection.vue";
import SessionsSection from "../components/settings/SessionsSection.vue";
import UserWebhooksSection from "../components/settings/UserWebhooksSection.vue";
import { usePayments } from "../composables/usePayments.ts";
import { useProfile } from "../composables/useProfile";
import { isNativeApp } from "../platform/serverConnection";
import PlaybackHistoryView from "./PlaybackHistoryView.vue";

type SettingsItem = {
	id: string;
	label: string;
	icon: string;
	keywords: string;
};

type SettingsGroup = {
	id: string;
	label: string;
	items: SettingsItem[];
};

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { profile } = useProfile();
const payments = usePayments();
void payments.load();

const searchQuery = ref("");

const groups = computed<SettingsGroup[]>(() => {
	const raw: SettingsGroup[] = [
		{
			id: "account",
			label: t("settings.groups.account"),
			items: [
				{ id: "profile", label: t("settings.tabs.profile"), icon: "lucide:user-round", keywords: "avatar name email linked account delete" },
			],
		},
		{
			id: "securityPrivacy",
			label: t("settings.groups.securityPrivacy"),
			items: [
				{ id: "security", label: t("settings.tabs.security"), icon: "lucide:shield-check", keywords: "password passkey fingerprint 2fa webauthn" },
				{ id: "sessions", label: t("settings.tabs.sessions"), icon: "lucide:laptop", keywords: "devices logins sign out revoke active sessions" },
				{ id: "privacy", label: t("settings.tabs.privacy"), icon: "lucide:eye", keywords: "visibility friends federation presence buddy" },
				{ id: "chatEncryption", label: t("settings.tabs.chatEncryption"), icon: "lucide:lock-keyhole", keywords: "chat encryption keys mls backup" },
			],
		},
		{
			id: "playbackMedia",
			label: t("settings.groups.playbackMedia"),
			items: [
				{ id: "defaultPlayback", label: t("playbackTabs.options"), icon: "lucide:play", keywords: "quality resolution 1080p 720p audio subtitle intro credits skip autoplay crop lyrics" },
				{ id: "playbackHistory", label: t("playbackTabs.history"), icon: "lucide:history", keywords: "watched history recently played clear" },
			],
		},
		{
			id: "experience",
			label: t("settings.groups.experience"),
			items: [
				{ id: "appearance", label: t("settings.tabs.appearance"), icon: "lucide:palette", keywords: "theme dark light preset columns grid sort reduce motion" },
				{ id: "homeContent", label: t("settings.tabs.homeContent"), icon: "lucide:layout-template", keywords: "home rows popular recommended recent hide watched" },
				{ id: "language", label: t("settings.tabs.language"), icon: "lucide:languages", keywords: "locale translation interface language" },
				{ id: "notifications", label: t("settings.tabs.notifications", "Notifications"), icon: "lucide:bell", keywords: "push email alerts notifications" },
			],
		},
		{
			id: "integrations",
			label: t("settings.groups.integrations"),
			items: [
				{ id: "connectedApps", label: t("oidc.connected.title"), icon: "lucide:app-window", keywords: "oauth oidc apps connected" },
				{ id: "webhooks", label: t("webhooks.title"), icon: "lucide:webhook", keywords: "webhooks automation events" },
				...(payments.active.value ? [{ id: "billing", label: t("settings.tabs.billing"), icon: "lucide:credit-card", keywords: "billing subscription plan invoices" }] : []),
				...(isNativeApp() ? [{ id: "server", label: t("native.server"), icon: "lucide:server", keywords: "server connection url" }] : []),
			],
		},
	];

	const q = searchQuery.value.trim().toLowerCase();
	if (!q) return raw;
	return raw
		.map((group) => ({
			...group,
			items: group.items.filter((item) => item.label.toLowerCase().includes(q) || item.keywords.includes(q) || group.label.toLowerCase().includes(q)),
		}))
		.filter((group) => group.items.length > 0);
});

const allItems = computed(() => groups.value.flatMap((group) => group.items));

const activeTab = computed({
	get: () => {
		const requested = typeof route.query.tab === "string" ? route.query.tab : "profile";
		if (requested === "passkeys") return "security";
		if (requested === "defaultPlayback" && route.query.playbackTab === "history") return "playbackHistory";
		return allItems.value.some((item) => item.id === requested) ? requested : (allItems.value[0]?.id ?? "profile");
	},
	set: (id: string) => {
		const { playbackTab: _ignored, ...rest } = route.query;
		void router.replace({ query: { ...rest, tab: id } });
	},
});

const activeItem = computed(() => allItems.value.find((item) => item.id === activeTab.value) ?? allItems.value[0]);

function selectTab(id: string) {
	activeTab.value = id;
}
</script>

<template>
	<div class="min-h-screen overflow-x-hidden bg-flixer-background font-sans text-flixer-text">
		<main class="page-gutter w-full pb-16 pt-24 lg:pt-28">
			<header class="admin-card mb-6 flex flex-wrap items-center justify-between gap-5 p-5 sm:p-6">
				<div class="flex min-w-0 items-center gap-4">
					<span class="grid size-12 shrink-0 place-items-center rounded border border-flixer-accent/25 bg-flixer-primary/20 text-flixer-accent shadow-inner shadow-white/5">
						<Icon icon="lucide:settings-2" class="size-6" aria-hidden="true" />
					</span>
					<div class="min-w-0">
						<div class="flex flex-wrap items-center gap-2.5">
							<h1 class="truncate text-2xl font-semibold tracking-tight text-white sm:text-3xl">{{ t("settings.title") }}</h1>
							<span v-if="profile?.displayName" class="rounded-full border border-flixer-border bg-flixer-surface/80 px-2.5 py-0.5 text-xs font-medium text-flixer-muted">
								{{ profile.displayName }}
							</span>
						</div>
						<p class="mt-1 text-sm text-flixer-muted">{{ t("settings.subtitle") }}</p>
					</div>
				</div>

				<div class="flex w-full flex-wrap items-center gap-3 sm:w-auto">
					<label class="relative flex-1 sm:w-64 sm:flex-initial">
						<Icon icon="lucide:search" class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-flixer-muted" aria-hidden="true" />
						<input
							v-model="searchQuery"
							type="search"
							:placeholder="t('settings.searchPlaceholder')"
							:aria-label="t('settings.searchPlaceholder')"
							class="h-10 w-full rounded border border-flixer-border bg-flixer-surface/80 pl-9 pr-3 text-sm text-flixer-text placeholder:text-flixer-muted focus:border-flixer-accent focus:outline-none"
						/>
					</label>
					<Button v-if="isNativeApp()" type="button" class="inline-flex h-10 items-center gap-2 rounded border border-flixer-border bg-white/5 px-4 text-sm font-medium text-flixer-text transition hover:border-white/20 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" @click="router.push({ name: 'connect' })">
						<Icon icon="lucide:server" class="size-4" aria-hidden="true" />
						{{ t("native.changeServer") }}
					</Button>
				</div>
			</header>

			<div class="grid min-w-0 gap-5 lg:grid-cols-[16.5rem_minmax(0,1fr)] lg:items-start">
				<nav class="admin-card min-w-0 overflow-hidden p-2.5 lg:sticky lg:top-20" :aria-label="t('settings.title')">
					<div class="flex gap-1.5 overflow-x-auto pb-1 lg:hidden" role="tablist" :aria-label="t('settings.title')">
						<Button v-for="item in allItems" :key="item.id" type="button" role="tab"
							class="flex h-10 shrink-0 items-center gap-2 rounded border-0 bg-transparent px-3 text-sm font-medium hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
							:class="activeTab === item.id ? 'bg-flixer-primary/20 text-white hover:bg-flixer-primary/20' : 'text-flixer-text/70'"
							:aria-selected="activeTab === item.id" aria-controls="settings-panel" @click="selectTab(item.id)">
							<Icon :icon="item.icon" class="size-4 shrink-0" aria-hidden="true" />
							<span class="whitespace-nowrap">{{ item.label }}</span>
						</Button>
					</div>

					<div class="hidden space-y-4 lg:block">
						<div v-for="group in groups" :key="group.id" class="space-y-1">
							<p class="px-3 pt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-flixer-muted/80">{{ group.label }}</p>
							<button v-for="item in group.items" :key="item.id" type="button"
								class="group box-border flex min-h-10 w-full items-center justify-start gap-3 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
								:class="activeTab === item.id ? 'bg-flixer-primary/20 text-white shadow-inner shadow-white/5 hover:bg-flixer-primary/20' : 'text-flixer-text/70 hover:bg-white/5 hover:text-white'"
								:aria-current="activeTab === item.id ? 'page' : undefined" @click="selectTab(item.id)">
								<span class="grid size-7 shrink-0 place-items-center rounded"
									:class="activeTab === item.id ? 'bg-flixer-primary/30 text-flixer-accent' : 'text-flixer-muted transition group-hover:text-white'">
									<Icon :icon="item.icon" class="size-4" aria-hidden="true" />
								</span>
								<span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
								<Icon v-if="activeTab === item.id" icon="lucide:chevron-right" class="size-4 shrink-0 text-flixer-accent" aria-hidden="true" />
							</button>
						</div>
						<p v-if="groups.length === 0" class="px-3 py-4 text-center text-xs text-flixer-muted">
							{{ t("settings.searchEmpty") }}
						</p>
					</div>
				</nav>

				<section id="settings-panel" class="admin-card min-w-0 p-5 sm:p-6 lg:p-7" role="region" :aria-label="activeItem?.label" tabindex="0">
					<div v-if="activeItem" class="mb-6 flex items-center gap-3 border-b border-flixer-border/50 pb-4">
						<span class="grid size-9 shrink-0 place-items-center rounded-lg border border-flixer-accent/25 bg-flixer-primary/15 text-flixer-accent">
							<Icon :icon="activeItem.icon" class="size-4" aria-hidden="true" />
						</span>
						<h2 class="text-base font-semibold tracking-tight text-white sm:text-lg">{{ activeItem.label }}</h2>
					</div>
					<Transition name="settings-panel" mode="out-in">
						<div :key="activeTab">
							<ProfileSection v-if="activeTab === 'profile'" />
							<SecuritySection v-else-if="activeTab === 'security'" />
							<SessionsSection v-else-if="activeTab === 'sessions'" />
							<PrivacySection v-else-if="activeTab === 'privacy'" />
							<ChatEncryptionSection v-else-if="activeTab === 'chatEncryption'" />
							<DefaultPlaybackOptionsSection v-else-if="activeTab === 'defaultPlayback'" />
							<PlaybackHistoryView v-else-if="activeTab === 'playbackHistory'" embedded />
							<AppearanceSection v-else-if="activeTab === 'appearance'" />
							<HomeContentSection v-else-if="activeTab === 'homeContent'" />
							<LanguageSection v-else-if="activeTab === 'language'" />
							<NotificationsSection v-else-if="activeTab === 'notifications'" />
							<ConnectedAppsSection v-else-if="activeTab === 'connectedApps'" />
							<UserWebhooksSection v-else-if="activeTab === 'webhooks'" />
							<BillingSection v-else-if="activeTab === 'billing'" />
							<ServerSection v-else-if="activeTab === 'server'" />
						</div>
					</Transition>
				</section>
			</div>
		</main>
	</div>
</template>

<style scoped>
.settings-panel-enter-active,
.settings-panel-leave-active {
	transition:
		opacity 140ms ease,
		transform 140ms ease;
}

.settings-panel-enter-from {
	opacity: 0;
	transform: translateY(4px);
}

.settings-panel-leave-to {
	opacity: 0;
	transform: translateY(-4px);
}

@media (prefers-reduced-motion: reduce) {
	.settings-panel-enter-active,
	.settings-panel-leave-active {
		transition: none;
	}
}
</style>
