<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink, useRoute } from "vue-router";
import { isActivePath } from "../../composables/homeNav";
import { useLiquidGlass } from "../../composables/useLiquidGlass";
import type { NavTab } from "../../types/media";

const props = defineProps<{ tabs: NavTab[]; forceVisible?: boolean; docked?: boolean }>();
const { t } = useI18n();
const route = useRoute();

const isDocked = ref(false);
const navRef = ref<HTMLElement | null>(null);
const listRef = ref<HTMLElement | null>(null);
const glassSurface = ref<HTMLElement | null>(null);
const isAdminRoute = computed(() => route.path === "/admin" || route.path.startsWith("/admin/"));
const { isActive: liquidGlassActive } = useLiquidGlass(glassSurface, () => ({
	enabled: !isAdminRoute.value,
	material: "thin",
	quality: "high",
	blur: 14,
	bezelWidth: isDocked.value ? 6 : 10,
	thickness: isDocked.value ? 6 : 10,
	refractionStrength: isDocked.value ? 4 : 8,
	chromaticAberration: 0.05,
	edgeHighlight: isDocked.value ? 0.2 : 0.35,
	specularStrength: 0.08,
	borderRadius: isDocked.value ? 0 : 12,
}));
const indicator = ref<{ left: number; width: number } | null>(null);
let observer: ResizeObserver | null = null;
let listObserver: ResizeObserver | null = null;

const searchTab = computed(() => props.tabs.find((tab) => tab.to === "/search"));
const stripTabs = computed(() => props.tabs.filter((tab) => tab.to !== "/search"));

function updateDocked() {
	isDocked.value = Boolean(props.docked) || window.scrollY > 24;
}

function updateIndicator(scrollIntoView = false) {
	const list = listRef.value;
	if (!list) {
		indicator.value = null;
		return;
	}
	const active = list.querySelector<HTMLElement>("[aria-current='page']");
	if (!active) {
		indicator.value = null;
		return;
	}
	indicator.value = { left: active.offsetLeft + 10, width: Math.max(12, active.offsetWidth - 20) };
	if (scrollIntoView) {
		active.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
	}
}

watch(() => props.docked, updateDocked);
watch(
	() => [route.path, stripTabs.value.length],
	async () => {
		await nextTick();
		updateIndicator(true);
	},
	{ immediate: true },
);

// Other fixed UI (the mini player) sits above the tab bar using this height.
function publishHeight() {
	document.documentElement.style.setProperty("--tabbar-height", `${navRef.value?.offsetHeight ?? 0}px`);
}

onMounted(() => {
	updateDocked();
	window.addEventListener("scroll", updateDocked, { passive: true });
	publishHeight();
	if (navRef.value && typeof ResizeObserver !== "undefined") {
		observer = new ResizeObserver(publishHeight);
		observer.observe(navRef.value);
	}
	if (listRef.value && typeof ResizeObserver !== "undefined") {
		listObserver = new ResizeObserver(() => updateIndicator(false));
		listObserver.observe(listRef.value);
	}
	void nextTick().then(() => updateIndicator(true));
});

onBeforeUnmount(() => {
	window.removeEventListener("scroll", updateDocked);
	observer?.disconnect();
	listObserver?.disconnect();
	document.documentElement.style.removeProperty("--tabbar-height");
});
</script>

<template>
	<nav
		ref="navRef"
		data-haptic
		class="mobile-tab-bar pointer-events-none fixed inset-x-0 bottom-0 z-30 transition-[padding] duration-300 ease-out"
		:class="[isDocked ? 'px-0' : 'nav-gutter', forceVisible ? '' : 'lg:hidden']"
		:style="{ paddingBottom: isDocked ? '0px' : 'max(0.75rem, env(safe-area-inset-bottom))' }"
		:aria-label="t('home.tabs')"
	>
		<div
			class="mobile-tab-bar__surface pointer-events-auto relative mx-auto flex items-center gap-1 border py-1 shadow-2xl shadow-black/50 transition-[border-radius,border-color,background-color] duration-300 ease-out"
			:class="[
				liquidGlassActive ? 'backdrop-blur-none' : 'backdrop-blur-2xl',
				isDocked
					? `w-full max-w-full rounded-none border-x-0 border-b-0 ${liquidGlassActive ? 'border-t-transparent bg-flixer-background/35' : 'border-t-white/10 bg-flixer-background/85'} nav-gutter`
					: `w-full rounded-xl ${liquidGlassActive ? 'border-transparent bg-flixer-background/20' : 'border-white/12 bg-flixer-background/55'} px-4 sm:px-5 md:px-6`,
			]"
			:style="isDocked ? { paddingBottom: 'max(0.25rem, env(safe-area-inset-bottom))' } : undefined"
		>
			<div v-if="liquidGlassActive" ref="glassSurface" class="pointer-events-none absolute inset-0 z-0 rounded-[inherit]" aria-hidden="true"></div>
			<div ref="listRef" class="nav-pill-list relative z-10 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5">
				<span
					aria-hidden="true"
					class="nav-indicator pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-flixer-accent shadow-[0_0_10px_var(--color-flixer-accent)]"
					:class="{ 'nav-indicator-visible': indicator }"
					:style="indicator ? { transform: `translateX(${indicator.left}px)`, width: `${indicator.width}px` } : undefined"
				></span>

				<RouterLink
					v-for="tab in stripTabs"
					:key="tab.to"
					:to="tab.to"
					class="group relative flex h-11 min-w-[3.75rem] shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-2.5 text-[10px] font-medium transition focus-visible:outline-2 focus-visible:outline-flixer-accent"
					:class="isActivePath(route.path, tab.to) ? 'text-white' : 'text-white/60 hover:text-white'"
					:aria-current="isActivePath(route.path, tab.to) ? 'page' : undefined"
				>
					<Icon
						:icon="tab.icon"
						class="size-[1.125rem] transition group-active:scale-90"
						:class="isActivePath(route.path, tab.to) ? 'text-flixer-accent' : ''"
						aria-hidden="true"
					/>
					<span class="whitespace-nowrap">{{ tab.label }}</span>
				</RouterLink>
			</div>

			<template v-if="searchTab">
				<div class="relative z-10 mx-0.5 h-6 w-px shrink-0 bg-white/10" aria-hidden="true"></div>
				<RouterLink
					:to="searchTab.to"
					class="relative z-10 grid size-10 shrink-0 place-items-center rounded-full transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-flixer-accent"
					:class="isActivePath(route.path, searchTab.to) ? 'bg-white/10 text-flixer-accent' : 'text-white/75 hover:text-white'"
					:aria-label="searchTab.label"
					:aria-current="isActivePath(route.path, searchTab.to) ? 'page' : undefined"
				>
					<Icon :icon="searchTab.icon" class="size-[1.125rem]" aria-hidden="true" />
				</RouterLink>
			</template>
		</div>
	</nav>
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
	transition:
		transform 0.3s cubic-bezier(0.22, 1, 0.36, 1),
		width 0.3s cubic-bezier(0.22, 1, 0.36, 1),
		opacity 0.15s ease;
}

.nav-indicator-visible {
	opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
	.nav-indicator {
		transition: none;
	}
}

@media (orientation: portrait) {
	html.capacitor .mobile-tab-bar.px-0 {
		padding-bottom: 0 !important;
	}

	html.capacitor .mobile-tab-bar.px-0 .mobile-tab-bar__surface {
		padding-inline: max(6vw, env(safe-area-inset-left, 0px)) max(6vw, env(safe-area-inset-right, 0px));
		padding-bottom: clamp(0.375rem, env(safe-area-inset-bottom, 0px), 0.75rem) !important;
	}
}

@media (orientation: landscape) {
	html.capacitor .mobile-tab-bar {
		padding-inline: 0;
		padding-bottom: 0 !important;
	}

	html.capacitor .mobile-tab-bar__surface {
		width: 100%;
		border-radius: 0;
		border-inline: 0;
		padding-bottom: 0 !important;
		padding-inline: max(6vw, env(safe-area-inset-left, 0px)) max(6vw, env(safe-area-inset-right, 0px));
		transition: none;
	}
}
</style>
