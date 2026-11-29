<script setup lang="ts">
import { Button } from "@ui-sdk/vue/button";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import BillingSection from "../components/payments/BillingSection.vue";
import ChatEncryptionSection from "../components/settings/ChatEncryptionSection.vue";
import ConnectedAppsSection from "../components/settings/ConnectedAppsSection.vue";
import DefaultPlaybackOptionsSection from "../components/settings/DefaultPlaybackOptionsSection.vue";
import LanguageSection from "../components/settings/LanguageSection.vue";
import NotificationsSection from "../components/settings/NotificationsSection.vue";
import PasskeysSection from "../components/settings/PasskeysSection.vue";
import ProfileSection from "../components/settings/ProfileSection.vue";
import ServerSection from "../components/settings/ServerSection.vue";
import UserWebhooksSection from "../components/settings/UserWebhooksSection.vue";
import PlaybackHistoryView from "./PlaybackHistoryView.vue";
import type { SettingsTab } from "../components/settings/SettingsTabs.vue";
import { usePayments } from "../composables/usePayments.ts";
import { isNativeApp } from "../platform/serverConnection";

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const payments = usePayments();
void payments.load();

const tabIcons: Record<string, string> = {
	profile: "lucide:user-round",
	passkeys: "lucide:fingerprint",
	language: "lucide:languages",
	notifications: "lucide:bell",
	defaultPlayback: "lucide:play",
	chatEncryption: "lucide:lock-keyhole",
	connectedApps: "lucide:app-window",
	billing: "lucide:credit-card",
	webhooks: "lucide:webhook",
};

const tabs = computed<SettingsTab[]>(() => {
	return [{ id: "profile", label: t("settings.tabs.profile") }, ...(!isNativeApp() ? [{ id: "passkeys" as const, label: t("settings.tabs.passkeys") }] : []), { id: "language", label: t("settings.tabs.language") }, { id: "notifications", label: t("settings.tabs.notifications", "Notifications") }, { id: "defaultPlayback", label: t("playbackTabs.title") }, { id: "chatEncryption", label: t("settings.tabs.chatEncryption") }, { id: "connectedApps", label: t("oidc.connected.title") }, { id: "webhooks", label: t("webhooks.title") }, ...(payments.active.value ? [{ id: "billing", label: t("settings.tabs.billing") }] : [])];
});

const activeTab = computed({
	get: () => {
		const requested = typeof route.query.tab === "string" ? route.query.tab : "profile";
		return tabs.value.some((tab) => tab.id === requested) ? requested : "profile";
	},
	set: (id: string) => {
		void router.replace({ query: { ...route.query, tab: id } });
	},
});

function selectTab(id: string) {
	activeTab.value = id;
}

const playbackTab = computed({
	get: () => route.query.playbackTab === "history" ? "history" : "options",
	set: (value: string) => {
		void router.replace({ query: { ...route.query, tab: "defaultPlayback", playbackTab: value }, hash: "" });
	},
});
const playbackOpen = ref(activeTab.value === "defaultPlayback");
watch(activeTab, (tab) => { playbackOpen.value = tab === "defaultPlayback"; });
const playbackPages = [
	{ id: "options", icon: "lucide:sliders-horizontal" },
	{ id: "history", icon: "lucide:history" },
];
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
						<h1 class="truncate text-2xl font-semibold tracking-tight text-white sm:text-3xl">{{ t("settings.title") }}</h1>
						<p class="mt-1 text-sm text-flixer-muted">{{ t("settings.subtitle") }}</p>
					</div>
				</div>
				<Button v-if="isNativeApp()" type="button" class="inline-flex h-auto items-center gap-2 rounded border border-flixer-border bg-white/5 px-4 py-2.5 text-sm font-medium text-flixer-text transition hover:border-white/20 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" @click="router.push({ name: 'connect' })">
					<Icon icon="lucide:server" class="size-4" aria-hidden="true" />
					{{ t("native.changeServer") }}
				</Button>
			</header>

			<div class="grid min-w-0 gap-5 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start">
				<nav class="admin-card min-w-0 p-2 lg:sticky lg:top-20" :aria-label="t('settings.title')">
					<div class="lg:hidden">
						<div class="flex gap-1 overflow-x-auto" role="tablist" :aria-label="t('settings.title')">
							<Button v-for="tab in tabs" :key="tab.id" type="button" role="tab" class="flex h-11 shrink-0 items-center gap-2 rounded border-0 bg-transparent px-3 text-sm font-medium hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" :class="activeTab === tab.id ? 'bg-flixer-primary/20 text-white hover:bg-flixer-primary/20' : 'text-flixer-text/70'" :aria-selected="activeTab === tab.id" aria-controls="settings-panel" @click="tab.id === 'defaultPlayback' ? playbackTab = 'options' : selectTab(tab.id)">
								<Icon :icon="tabIcons[tab.id] ?? 'lucide:settings-2'" class="size-4 shrink-0" aria-hidden="true" /><span class="whitespace-nowrap">{{ tab.label }}</span>
							</Button>
						</div>
						<div v-if="activeTab === 'defaultPlayback'" class="mt-1 flex gap-1 overflow-x-auto border-t border-flixer-border/20 pt-1" :aria-label="t('playbackTabs.title')">
							<Button v-for="entry in playbackPages" :key="entry.id" type="button" class="flex h-8 shrink-0 items-center gap-2 rounded border bg-transparent px-3 text-xs font-normal hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" :class="playbackTab === entry.id ? 'border-flixer-accent/25 bg-flixer-primary/20 text-white' : 'border-transparent text-flixer-text/70'" :aria-current="playbackTab === entry.id ? 'page' : undefined" @click="playbackTab = entry.id"><Icon :icon="entry.icon" class="size-3.5 shrink-0" aria-hidden="true" />{{ t(`playbackTabs.${entry.id}`) }}</Button>
						</div>
					</div>
					<div class="hidden space-y-1 lg:block">
						<div v-for="tab in tabs" :key="tab.id">
							<Button v-if="tab.id === 'defaultPlayback'" type="button" class="group flex h-auto min-h-11 w-full justify-start gap-3 rounded border-0 bg-transparent px-3 py-2.5 text-left text-sm font-medium text-flixer-text/70 hover:bg-white/5 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" :class="activeTab === tab.id ? 'text-white' : ''" :aria-expanded="playbackOpen" aria-controls="settings-playback-pages" @click="playbackOpen = !playbackOpen">
								<span class="grid size-8 shrink-0 place-items-center rounded" :class="activeTab === tab.id ? 'bg-flixer-primary/30 text-flixer-accent' : 'text-flixer-muted group-hover:text-white'"><Icon :icon="tabIcons[tab.id]" class="size-4" aria-hidden="true" /></span>
								<span class="min-w-0 flex-1 truncate">{{ tab.label }}</span><Icon icon="lucide:chevron-down" class="size-4 shrink-0 transition-transform motion-reduce:transition-none" :class="playbackOpen ? 'rotate-180' : ''" aria-hidden="true" />
							</Button>
							<Transition name="settings-subnav">
								<div v-if="tab.id === 'defaultPlayback' && playbackOpen" id="settings-playback-pages" class="overflow-hidden">
									<ul class="ml-5 mt-1 grid gap-1 border-l border-flixer-border/50 pl-3">
										<li v-for="entry in playbackPages" :key="entry.id"><Button type="button" class="flex h-9 w-full justify-start gap-2.5 rounded border bg-transparent px-3 text-left text-sm font-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" :class="activeTab === 'defaultPlayback' && playbackTab === entry.id ? 'border-flixer-accent/25 bg-flixer-primary/20 text-white hover:bg-flixer-primary/20' : 'border-transparent text-flixer-text/70 hover:bg-white/5 hover:text-white'" :aria-current="activeTab === 'defaultPlayback' && playbackTab === entry.id ? 'page' : undefined" @click="playbackTab = entry.id"><Icon :icon="entry.icon" class="size-4 shrink-0 opacity-80" aria-hidden="true" /><span class="truncate">{{ t(`playbackTabs.${entry.id}`) }}</span></Button></li>
									</ul>
								</div>
							</Transition>
							<Button v-if="tab.id !== 'defaultPlayback'" type="button" class="group flex h-auto min-h-11 w-full justify-start gap-3 rounded border-0 bg-transparent px-3 py-2.5 text-left text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" :class="activeTab === tab.id ? 'bg-flixer-primary/20 text-white shadow-inner shadow-white/5 hover:bg-flixer-primary/20' : 'text-flixer-text/70 hover:bg-white/5 hover:text-white'" :aria-current="activeTab === tab.id ? 'page' : undefined" @click="selectTab(tab.id)">
								<span class="grid size-8 shrink-0 place-items-center rounded" :class="activeTab === tab.id ? 'bg-flixer-primary/30 text-flixer-accent' : 'text-flixer-muted transition group-hover:text-white'"><Icon :icon="tabIcons[tab.id] ?? 'lucide:settings-2'" class="size-4" aria-hidden="true" /></span><span class="min-w-0 flex-1 truncate">{{ tab.label }}</span><Icon v-if="activeTab === tab.id" icon="lucide:chevron-right" class="size-4" aria-hidden="true" />
							</Button>
						</div>
					</div>
				</nav>

				<section id="settings-panel" class="admin-card min-w-0 p-5 sm:p-6 lg:p-7" role="region" :aria-label="activeTab === 'defaultPlayback' ? t(`playbackTabs.${playbackTab}`) : tabs.find((tab) => tab.id === activeTab)?.label" tabindex="0">
					<Transition name="settings-panel" mode="out-in">
						<div :key="activeTab">
							<ProfileSection v-if="activeTab === 'profile'" />
							<PasskeysSection v-else-if="activeTab === 'passkeys'" />
							<LanguageSection v-else-if="activeTab === 'language'" />
							<NotificationsSection v-else-if="activeTab === 'notifications'" />
							<template v-else-if="activeTab === 'defaultPlayback'">
								<DefaultPlaybackOptionsSection v-if="playbackTab === 'options'" />
								<PlaybackHistoryView v-else embedded />
							</template>
							<ChatEncryptionSection v-else-if="activeTab === 'chatEncryption'" />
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
.settings-subnav-enter-active,
.settings-subnav-leave-active {
	transition: max-height 240ms ease, opacity 240ms ease;
	max-height: 6rem;
}
.settings-subnav-enter-from,
.settings-subnav-leave-to {
	max-height: 0;
	opacity: 0;
}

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
	.settings-subnav-enter-active,
	.settings-subnav-leave-active {
		transition: none;
	}
	.settings-panel-enter-active,
	.settings-panel-leave-active {
		transition: none;
	}
}
</style>
