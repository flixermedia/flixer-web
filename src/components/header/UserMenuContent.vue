<script setup lang="ts">
import { ModalClosedError, openModal } from "@kolirt/vue-modal";
import { Button } from "@ui-sdk/vue/button";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";
import { useAccess } from "../../composables/useAccess";
import { useProfile } from "../../composables/useProfile";
import { useRequestsConfig } from "../../composables/useRequestsConfig";
import UserAvatar from "../ui/UserAvatar.vue";
import { isTvMode } from "../../platform/tvMode";

defineProps<{ isSigningOut: boolean }>();
const emit = defineEmits<{ close: []; logout: [] }>();

const { t } = useI18n();
const { profile } = useProfile();
const { enabled: requestsEnabled } = useRequestsConfig();

const { load: loadAccess, requestUnlock, relock, isUnlocked, canUnlock, hasLimits } = useAccess();
onMounted(() => void loadAccess());

const isAdmin = computed(() => profile.value?.role === "admin");
const open = ref<"preferences" | "admin" | null>(null);

const row = "flex h-auto w-full items-center justify-start gap-3 rounded-lg border-0 bg-transparent px-3 py-2 text-left text-sm font-normal text-flixer-text transition hover:bg-white/[0.08] focus-visible:bg-white/[0.08] focus-visible:outline-none";
const iconClass = "size-4 shrink-0 text-flixer-muted";
const subRow = "flex h-auto w-full items-center justify-start gap-3 rounded-lg border-0 bg-transparent py-2 pl-9 pr-3 text-left text-sm font-normal text-flixer-text/90 transition hover:bg-white/[0.08] focus-visible:bg-white/[0.08] focus-visible:outline-none";

function collapsedStyle(element: Element, height: string) {
	const panel = element as HTMLElement
	panel.style.height = height
	panel.style.overflow = 'hidden'
}

function animateTo(element: Element, height: string | (() => string)) {
	const panel = element as HTMLElement
	panel.style.transition = 'height 220ms cubic-bezier(0.4, 0, 0.2, 1)'
	requestAnimationFrame(() => {
		panel.style.height = typeof height === 'function' ? height() : height
	})
}

function settle(element: Element, height: string) {
	const panel = element as HTMLElement
	panel.style.height = height
	panel.style.overflow = ''
	panel.style.transition = ''
}

const accordion = {
	onBeforeEnter: (el: Element) => collapsedStyle(el, '0'),
	onEnter: (el: Element) => animateTo(el, () => `${(el as HTMLElement).scrollHeight}px`),
	onAfterEnter: (el: Element) => settle(el, 'auto'),
	onBeforeLeave: (el: Element) => {
		collapsedStyle(el, `${(el as HTMLElement).scrollHeight}px`)
		void (el as HTMLElement).offsetHeight
	},
	onLeave: (el: Element) => animateTo(el, '0'),
	onAfterLeave: (el: Element) => settle(el, ''),
}

function toggle(section: "preferences" | "admin") {
	open.value = open.value === section ? null : section;
}

async function openLanguage() {
	emit("close");
	const { default: LanguageModal } = await import("../ui/LanguageModal.vue");
	void openModal(LanguageModal).catch(() => undefined);
}

async function openTheme() {
	emit("close");
	const { default: ThemeModal } = await import("../ui/ThemeModal.vue");
	void openModal(ThemeModal).catch(() => undefined);
}

async function openQuickConnect() {
	emit("close");
	const { default: QuickConnectModal } = await import("../auth/QuickConnectModal.vue");
	void openModal(QuickConnectModal).catch((error: unknown) => {
		if (!(error instanceof ModalClosedError)) console.error("[quick-connect] could not open approval dialog", error);
	});
}

async function openRemotePlayback() {
	emit("close");
	const { default: RemotePlaybackModal } = await import("../player/RemotePlaybackModal.vue");
	void openModal<void>(RemotePlaybackModal).catch((error: unknown) => {
		if (!(error instanceof ModalClosedError)) console.error("[remote-playback] could not open remote playback", error);
	});
}
</script>

<template>
	<div v-if="profile" class="flex items-center gap-3 border-b border-white/10 px-4 py-3">
		<span class="block size-10 shrink-0 overflow-hidden rounded-full text-sm ring-1 ring-white/15"><UserAvatar :avatar-url="profile.avatarUrl" :name="profile.displayName" /></span>
		<div class="min-w-0">
			<p class="truncate text-sm font-semibold text-white">{{ profile.displayName }}</p>
			<p class="truncate text-xs text-flixer-muted">{{ profile.username }}</p>
		</div>
	</div>

	<div class="p-1.5">

	<RouterLink v-if="profile" :to="{ name: 'profile', params: { username: profile.username } }" :class="row" role="menuitem" @click="emit('close')"><Icon icon="lucide:user-round" :class="iconClass" aria-hidden="true" />{{ t("header.profile") }}</RouterLink>
	<RouterLink to="/downloads" :class="row" role="menuitem" @click="emit('close')"><Icon icon="lucide:download" :class="iconClass" aria-hidden="true" />{{ t("downloads.title") }}</RouterLink>
	<Button v-if="!isTvMode" type="button" :class="row" role="menuitem" aria-haspopup="dialog" @click="openRemotePlayback"><Icon icon="lucide:monitor-play" :class="iconClass" aria-hidden="true" />{{ t("remotePlayback.menu") }}</Button>

	<RouterLink to="/people" :class="row" role="menuitem" @click="emit('close')"><Icon icon="lucide:users" :class="iconClass" aria-hidden="true" />{{ t("header.people") }}</RouterLink>
	<RouterLink v-if="!isAdmin" to="/issues" :class="row" role="menuitem" @click="emit('close')"><Icon icon="lucide:flag" :class="iconClass" aria-hidden="true" />{{ t("issues.myReports") }}</RouterLink>
	<RouterLink v-if="requestsEnabled" to="/requests" :class="row" role="menuitem" @click="emit('close')"><Icon icon="lucide:clapperboard" :class="iconClass" aria-hidden="true" />{{ t("requests.nav.requests") }}</RouterLink>
	<Button type="button" :class="row" role="menuitem" aria-haspopup="dialog" @click="openQuickConnect"><Icon icon="lucide:monitor-smartphone" :class="iconClass" aria-hidden="true" />{{ t("auth.quickConnectMenu") }}</Button>

	<Button v-if="hasLimits && (isUnlocked || canUnlock)" type="button" :class="row" role="menuitem" @click="emit('close'); isUnlocked ? relock() : requestUnlock()">
		<Icon :icon="isUnlocked ? 'lucide:lock' : 'lucide:lock-keyhole-open'" :class="iconClass" aria-hidden="true" />
		<span class="min-w-0"><span class="block">{{ t(isUnlocked ? "access.unlockedMenu" : "access.lockedMenu") }}</span><span class="block text-xs text-flixer-muted">{{ t(isUnlocked ? "access.unlockedMenuDescription" : "access.lockedMenuDescription") }}</span></span>
	</Button>

	<div class="my-1.5 h-px bg-white/10"></div>

	<Button type="button" :class="row" role="menuitem" aria-haspopup="true" :aria-expanded="open === 'preferences'" @click="toggle('preferences')">
		<Icon icon="lucide:sliders-horizontal" :class="iconClass" aria-hidden="true" />
		<span class="flex-1">{{ t("header.preferences") }}</span>
		<Icon icon="lucide:chevron-down" class="size-4 text-flixer-muted transition-transform" :class="open === 'preferences' ? 'rotate-180' : ''" aria-hidden="true" />
	</Button>
	<Transition v-bind="accordion">
	<div v-if="open === 'preferences'" role="group">
		<Button type="button" :class="subRow" role="menuitem" @click="openLanguage"><Icon icon="lucide:languages" :class="iconClass" aria-hidden="true" />{{ t("header.language") }}</Button>
		<Button type="button" :class="subRow" role="menuitem" @click="openTheme"><Icon icon="lucide:palette" :class="iconClass" aria-hidden="true" />{{ t("header.theme") }}</Button>
		<RouterLink to="/settings" :class="subRow" role="menuitem" @click="emit('close')"><Icon icon="lucide:settings" :class="iconClass" aria-hidden="true" />{{ t("header.settings") }}</RouterLink>
	</div>
	</Transition>

	<template v-if="isAdmin">
		<Button type="button" :class="row" role="menuitem" aria-haspopup="true" :aria-expanded="open === 'admin'" @click="toggle('admin')">
			<Icon icon="lucide:shield-check" :class="iconClass" aria-hidden="true" />
			<span class="flex-1">{{ t("header.administration") }}</span>
			<Icon icon="lucide:chevron-down" class="size-4 text-flixer-muted transition-transform" :class="open === 'admin' ? 'rotate-180' : ''" aria-hidden="true" />
		</Button>
		<Transition v-bind="accordion">
		<div v-if="open === 'admin'" role="group">
			<RouterLink to="/admin" :class="subRow" role="menuitem" @click="emit('close')"><Icon icon="lucide:layout-dashboard" :class="iconClass" aria-hidden="true" />{{ t("header.adminDashboard") }}</RouterLink>
			<RouterLink :to="{ name: 'issues' }" :class="subRow" role="menuitem" @click="emit('close')"><Icon icon="lucide:ticket" :class="iconClass" aria-hidden="true" />{{ t("header.manageIssues") }}</RouterLink>
		</div>
		</Transition>
	</template>

	<div class="my-1.5 h-px bg-white/10"></div>

	<Button type="button" class="flex h-auto w-full items-center justify-start gap-3 rounded-lg border-0 bg-transparent px-3 py-2 text-left text-sm font-normal text-red-300 transition hover:bg-red-500/10 focus-visible:outline-none disabled:cursor-wait disabled:opacity-70" role="menuitem" :disabled="isSigningOut" @click="emit('logout')">
		<Icon icon="lucide:log-out" class="size-4 shrink-0" aria-hidden="true" />
		{{ isSigningOut ? t("header.signingOut") : t("header.signOut") }}
	</Button>
	</div>
</template>
