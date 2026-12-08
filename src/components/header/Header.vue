<script setup lang="ts">
import { Button } from "@ui-sdk/vue/button";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink, useRoute } from "vue-router";
import logoUrl from "../../../resources/logo/flixer-logo.svg";
import { useAppearance } from "../../composables/useAppearance";
import { useLiquidGlass } from "../../composables/useLiquidGlass";
import { isActivePath } from "../../composables/homeNav";
import { useChatFeature } from "../../composables/useChat";
import { useProfile } from "../../composables/useProfile";
import { useRequestsConfig } from "../../composables/useRequestsConfig";
import { nativeNavigationEnabled } from "../../platform/nativeNavigation";
import type { NavLink } from "../../types/media";
import ChatButton from "./ChatButton.vue";
import NotificationBell from "./NotificationBell.vue";
import PartyButton from "./PartyButton.vue";
import UserMenuContent from "./UserMenuContent.vue";
import UserAvatar from "../ui/UserAvatar.vue";

const props = withDefaults(
	defineProps<{
		links: NavLink[];
		isSigningOut: boolean;
		navPosition?: "center" | "start";
		navBackground?: boolean;
		docked?: boolean;
		disableScrollCollapse?: boolean;
		forceMobile?: boolean;
	}>(),
	{ navPosition: "center", navBackground: true, docked: false, disableScrollCollapse: false, forceMobile: false },
);

const emit = defineEmits<{ logout: [] }>();

const { t } = useI18n();
const { logoUrl: customLogo, appName, showName, activeTheme } = useAppearance();
const logoSrc = computed(() => customLogo.value ?? logoUrl);
const headerStyle = computed(() => activeTheme.value?.config.header.style ?? "floating");
const headerHeight = computed(() => ({ compact: "h-14", standard: "h-16", tall: "h-[4.5rem]" })[activeTheme.value?.config.header.height ?? "standard"]);
const barLook = computed(() => scrolled.value || headerStyle.value === "bar" || headerStyle.value === "minimal");
const navLook = computed(() => {
	if (headerStyle.value === "minimal") return "max-w-full rounded-none border-x-0 border-t-0 border-white/10 bg-flixer-background backdrop-blur-none! nav-gutter";
	if (barLook.value) {
		const shadow = route.name === "chat" ? "" : " shadow-lg shadow-black/40";
		const bg = liquidGlassActive.value ? "bg-flixer-background/35 border-transparent" : "bg-flixer-background/85 border-white/10";
		return `max-w-full rounded-none border-x-0 border-t-0 ${bg}${shadow} nav-gutter`;
	}
	if (headerStyle.value === "transparent") return "w-full rounded-xl border-transparent bg-transparent backdrop-blur-none!";
	const bg = liquidGlassActive.value ? "bg-flixer-background/20 border-transparent" : "bg-flixer-background/55 border-white/12";
	return `w-full rounded-xl ${bg} shadow-2xl shadow-black/50`;
});
const effectiveNavPosition = computed(() => (activeTheme.value?.config.header.navAlign === "start" ? "start" : props.navPosition));
const { profile, load: loadProfile } = useProfile();
const { chatEnabled } = useChatFeature();
const { load: loadRequestsConfig } = useRequestsConfig();
const menuOpen = ref(false);
const scrolledPast = ref(false);
const scrolled = computed(() => props.docked || (!props.disableScrollCollapse && scrolledPast.value));
const menuRoot = ref<HTMLElement | null>(null);
const menuPanel = ref<HTMLElement | null>(null);
const route = useRoute();
watch(() => route.path, () => { menuOpen.value = false; });
const navList = ref<HTMLElement | null>(null);
const glassSurface = ref<HTMLElement | null>(null);
const isAdminRoute = computed(() => route.path === "/admin" || route.path.startsWith("/admin/"));
const { isActive: liquidGlassActive } = useLiquidGlass(glassSurface, () => ({
	enabled: !isAdminRoute.value && headerStyle.value !== "minimal" && headerStyle.value !== "transparent",
	material: "regular",
	quality: "high",
	blur: 18,
	bezelWidth: barLook.value ? 6 : 12,
	thickness: barLook.value ? 6 : 10,
	refractionStrength: barLook.value ? 4 : 8,
	chromaticAberration: 0.05,
	edgeHighlight: barLook.value ? 0.2 : 0.35,
	specularStrength: 0.08,
	borderRadius: barLook.value ? 0 : 12,
}));
const indicator = ref<{ left: number; top: number; width: number; height: number } | null>(null);
let navResizeObserver: ResizeObserver | undefined;

function updateIndicator() {
	const list = navList.value;
	const active = list?.querySelector<HTMLElement>('a[aria-current="page"]');
	if (!list || !active) {
		indicator.value = null;
		return;
	}
	const listRect = list.getBoundingClientRect();
	const activeRect = active.getBoundingClientRect();
	if (!activeRect.width || !activeRect.height) {
		indicator.value = null;
		return;
	}
	indicator.value = {
		left: activeRect.left - listRect.left,
		top: activeRect.top - listRect.top,
		width: activeRect.width,
		height: activeRect.height,
	};
}

async function observeNavigation() {
	await nextTick();
	navResizeObserver?.disconnect();
	if (navList.value && navResizeObserver) {
		navResizeObserver.observe(navList.value);
		navList.value.querySelectorAll("a").forEach((link) => navResizeObserver?.observe(link));
	}
	updateIndicator();
}

watch([() => route.path, () => props.links], () => void observeNavigation(), { deep: true, flush: "post" });
watch(navList, () => void observeNavigation(), { flush: "post" });

function onScroll() {
	scrolledPast.value = window.scrollY > 24;
}

function onPointerDown(event: PointerEvent) {
	const target = event.target as Node;
	if (menuOpen.value && !menuRoot.value?.contains(target) && !menuPanel.value?.contains(target)) {
		menuOpen.value = false;
	}
}

function onKeydown(event: KeyboardEvent) {
	if (event.key === "Escape") {
		menuOpen.value = false;
	}
}

onMounted(() => {
	navResizeObserver = new ResizeObserver(updateIndicator);
	void observeNavigation();
	void loadProfile();
	void loadRequestsConfig();
	onScroll();
	window.addEventListener("scroll", onScroll, { passive: true });
	document.addEventListener("pointerdown", onPointerDown);
	document.addEventListener("keydown", onKeydown);
});

onBeforeUnmount(() => {
	navResizeObserver?.disconnect();
	window.removeEventListener("scroll", onScroll);
	document.removeEventListener("pointerdown", onPointerDown);
	document.removeEventListener("keydown", onKeydown);
});

const iconButton = "grid size-9 place-items-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent";
</script>

<template>
	<header class="app-header fixed inset-x-0 top-0 z-40 font-sans text-flixer-text transition-[top,padding] duration-300 ease-out" :class="barLook ? 'is-scrolled p-0' : 'nav-gutter pt-3 sm:pt-4'">
		<nav data-haptic class="relative mx-auto grid grid-cols-[auto_1fr] items-center gap-4 border px-4 transition-all duration-300 ease-out sm:px-5 md:px-6" :class="[headerHeight, liquidGlassActive ? 'backdrop-blur-none' : 'backdrop-blur-2xl', forceMobile ? '' : effectiveNavPosition === 'start' ? 'lg:grid-cols-[auto_minmax(0,1fr)_auto]' : 'lg:grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)]', navLook]" :aria-label="t('header.mainNavigation')">
			<div v-if="liquidGlassActive" ref="glassSurface" class="pointer-events-none absolute inset-0 z-0 rounded-[inherit]" aria-hidden="true"></div>
			<RouterLink class="relative z-10 group flex shrink-0 items-center gap-2.5 justify-self-start rounded-lg pr-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" to="/" :aria-label="t('header.flixerHome')">
				<img :src="logoSrc" alt="" class="size-9 shrink-0 object-contain transition-transform duration-200 group-hover:scale-105" />
				<span v-if="showName" class="whitespace-nowrap text-lg font-bold tracking-tight text-white">{{ appName }}</span>
			</RouterLink>

			<div v-if="!forceMobile" class="relative z-10 hidden min-w-0 max-w-full lg:block" :class="effectiveNavPosition === 'start' ? 'justify-self-start' : 'justify-self-center'">
				<slot name="nav">
					<ul v-if="links.length" ref="navList" class="nav-pill-list relative flex max-w-full items-center gap-2 overflow-x-auto py-1">
						<li aria-hidden="true" class="nav-indicator pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-flixer-accent shadow-[0_0_10px_var(--color-flixer-accent)]" :class="{ 'nav-indicator-visible': indicator }" :style="indicator ? { transform: `translateX(${indicator.left}px)`, width: `${indicator.width}px` } : undefined"></li>
						<li v-for="link in links" :key="link.to" class="relative shrink-0">
							<RouterLink :to="link.to" class="block whitespace-nowrap px-3 py-2 text-sm font-medium transition xl:px-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" :class="isActivePath(route.path, link.to) ? 'text-white' : 'text-white/60 hover:text-white'" :aria-current="isActivePath(route.path, link.to) ? 'page' : undefined">{{ link.label }}</RouterLink>
						</li>
					</ul>
				</slot>
			</div>

			<div class="relative z-10 flex items-center justify-self-end gap-1.5">
				<RouterLink v-if="!forceMobile" :to="{ name: 'search' }" :class="`hidden lg:grid ${iconButton}`" :aria-label="t('header.search')">
					<Icon icon="lucide:search" class="size-[1.125rem]" aria-hidden="true" />
				</RouterLink>

				<ChatButton v-if="!forceMobile && chatEnabled" :button-class="`hidden lg:grid relative ${iconButton}`" />

				<PartyButton :key="route.path" :button-class="`relative ${iconButton}`" />

				<NotificationBell :key="route.path" :button-class="`relative ${iconButton}`" />

				<div ref="menuRoot" class="relative ml-1">
					<Button type="button" class="grid size-9 place-items-center rounded-full border-0 bg-transparent p-0 ring-2 ring-white/15 transition hover:bg-transparent hover:ring-white/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" :aria-label="t('header.accountMenu')" aria-haspopup="menu" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">
						<span class="block size-9 overflow-hidden rounded-full text-sm">
							<UserAvatar :avatar-url="profile?.avatarUrl" :name="profile?.displayName" />
						</span>
					</Button>

					<Teleport to="body" :disabled="!nativeNavigationEnabled">
						<Transition enter-active-class="transition duration-150 ease-out" enter-from-class="translate-y-1 opacity-0" leave-active-class="transition duration-100 ease-in" leave-to-class="translate-y-1 opacity-0">
							<div v-if="menuOpen" ref="menuPanel" class="w-72 origin-top-right overflow-hidden rounded-xl border border-white/12 bg-flixer-surface/95 shadow-2xl shadow-black/70 backdrop-blur-2xl" :class="nativeNavigationEnabled ? 'fixed right-4 z-[70]' : 'absolute right-0 top-full z-50 mt-3'" :style="nativeNavigationEnabled ? { top: 'calc(env(safe-area-inset-top, 0px) + 4.5rem)' } : undefined" role="menu">
								<UserMenuContent :is-signing-out="isSigningOut" @close="menuOpen = false" @logout="emit('logout')" />
							</div>
						</Transition>
					</Teleport>
				</div>
			</div>
		</nav>
	</header>
</template>

<style scoped>
.nav-pill-list {
	scrollbar-width: none;
}

.nav-pill-list::-webkit-scrollbar {
	display: none;
}

.nav-indicator {
	opacity: 0;
	transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), width 0.3s cubic-bezier(0.22, 1, 0.36, 1), height 0.3s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.15s ease;
}

.nav-indicator-visible {
	opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
	.nav-indicator {
		transition: none;
	}
}

html.capacitor .app-header {
	top: 0;
	padding-top: env(safe-area-inset-top, 0px) !important;
}

html.capacitor .app-header.is-scrolled {
	top: 0;
	padding-top: env(safe-area-inset-top, 0px) !important;
}

html.capacitor .app-header.is-scrolled nav {
	padding-bottom: 10px;
}

@media (orientation: portrait) {
	html.capacitor .app-header::before {
		position: absolute;
		inset: 0 0 auto;
		z-index: -1;
		height: max(env(safe-area-inset-top, 0px), 3rem);
		background: var(--color-flixer-background);
		content: "";
		pointer-events: none;
	}
}

@media (orientation: landscape) {
	html.capacitor .app-header {
		position: fixed !important;
		top: 0 !important;
		right: 0 !important;
		left: 0 !important;
		padding: 0 !important;
		transition: none;
	}

	html.capacitor .app-header nav {
		width: 100vw;
		max-width: none;
		margin-inline: 0;
		padding-inline: max(6vw, env(safe-area-inset-left, 0px)) max(6vw, env(safe-area-inset-right, 0px));
		border-radius: 0;
		border-right: 0;
		border-left: 0;
		border-top: 0;
		padding-bottom: 0 !important;
		transition: none;
	}
}
</style>
