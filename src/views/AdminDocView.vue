<script setup lang="ts">
import { computed, watchEffect } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink, useRoute } from "vue-router";
import { getAdminDocMarkdown, normalizeAdminDocId, renderAdminDocHtml } from "../components/admin/adminDocs";
import { ADMIN_PAGE_ICONS } from "../components/admin/adminIcons";
import { adminQuery, tabOf, type AdminPageId } from "../components/admin/adminNav";

const route = useRoute();
const { t, te } = useI18n();
const label = (key: string, fallback: string, params?: Record<string, unknown>) =>
	te(key) ? (params ? t(key, params) : t(key)) : fallback;

const requestedPage = computed(() => {
	const raw = route.params.page;
	if (Array.isArray(raw)) return raw[0] || "overview";
	return typeof raw === "string" && raw.trim() ? raw.trim() : "overview";
});

const normalizedPage = computed(() => normalizeAdminDocId(requestedPage.value));
const markdown = computed(() => getAdminDocMarkdown(requestedPage.value));
const isFound = computed(() => markdown.value !== null);
const activePageId = computed<AdminPageId | null>(() => {
	if (!isFound.value) return null;
	return tabOf(normalizedPage.value) ? (normalizedPage.value as AdminPageId) : null;
});
const activeTabId = computed(() => (activePageId.value ? tabOf(activePageId.value) : null));
const markdownHeading = computed(() => {
	const match = /^#\s+(.+)$/m.exec(markdown.value ?? "");
	return match?.[1]?.trim() || null;
});
const featureTitle = computed(() =>
	activePageId.value ? t(`admin.pages.${activePageId.value}`) : markdownHeading.value || requestedPage.value,
);
const featureSubtitle = computed(() => (activePageId.value ? t(`admin.subtitles.${activePageId.value}`) : ""));
const featureIcon = computed(() => (activePageId.value ? ADMIN_PAGE_ICONS[activePageId.value] : "lucide:book-open"));

const renderedHtml = computed(() => (markdown.value ? renderAdminDocHtml(markdown.value) : ""));

const adminFeatureLocation = computed(() => {
	if (!activePageId.value || !activeTabId.value) return { name: "admin" };
	return { name: "admin", query: adminQuery(activeTabId.value, activePageId.value) };
});

watchEffect(() => {
	if (typeof document === "undefined") return;
	document.title = isFound.value ? `${featureTitle.value} — Flixer` : "Documentation — Flixer";
});
</script>

<template>
	<div class="min-h-screen bg-flixer-background font-sans text-flixer-text">
		<div class="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
			<header class="admin-card mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl p-5">
				<div class="flex min-w-0 items-start gap-3.5">
					<span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-flixer-primary/15 text-flixer-accent ring-1 ring-flixer-accent/25">
						<Icon :icon="featureIcon" class="size-5" aria-hidden="true" />
					</span>
					<div class="min-w-0">
						<h1 class="truncate text-xl font-semibold tracking-tight text-white">{{ featureTitle }}</h1>
						<p v-if="featureSubtitle" class="mt-0.5 text-sm text-flixer-muted">{{ featureSubtitle }}</p>
					</div>
				</div>
				<RouterLink
					:to="adminFeatureLocation"
					class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-flixer-accent/30 bg-flixer-primary/20 px-3 py-1.5 text-xs font-semibold text-white transition hover:border-flixer-accent/60 hover:bg-flixer-primary/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
				>
					<Icon icon="lucide:arrow-up-right" class="size-3.5" aria-hidden="true" />
					<span>{{ label("admin.docs.openFeature", "Open in Admin") }}</span>
				</RouterLink>
			</header>

			<main class="admin-card min-w-0 rounded-xl p-6 sm:p-8">
				<article v-if="isFound" class="flixer-doc-prose" v-html="renderedHtml" />
				<div v-else class="py-10 text-center">
					<span class="mx-auto flex size-12 items-center justify-center rounded-full bg-flixer-primary/15 text-flixer-accent ring-1 ring-flixer-accent/25">
						<Icon icon="lucide:file-question" class="size-6" aria-hidden="true" />
					</span>
					<h2 class="mt-4 text-lg font-semibold text-white">{{ label("admin.docs.notFoundTitle", "Documentation not found") }}</h2>
					<p class="mx-auto mt-2 max-w-md text-sm text-flixer-muted">{{ label("admin.docs.notFoundBody", `No documentation page exists for "${requestedPage}".`, { page: requestedPage }) }}</p>
					<RouterLink
						:to="{ name: 'admin-docs', params: { page: 'overview' } }"
						class="mt-5 inline-flex items-center gap-2 rounded-lg bg-flixer-primary px-4 py-2 text-xs font-semibold text-white transition hover:bg-flixer-primary/90"
					>
						{{ label("admin.docs.viewOverview", "View Dashboard Docs") }}
					</RouterLink>
				</div>
			</main>
		</div>
	</div>
</template>

<style scoped>
.flixer-doc-prose :deep(h1) {
	margin: 0 0 1rem;
	font-size: 1.5rem;
	font-weight: 700;
	line-height: 1.25;
	letter-spacing: -0.02em;
	color: #fff;
}

.flixer-doc-prose :deep(h2) {
	margin: 1.75rem 0 0.75rem;
	padding-bottom: 0.4rem;
	border-bottom: 1px solid color-mix(in srgb, var(--color-flixer-border) 60%, transparent);
	font-size: 1.125rem;
	font-weight: 600;
	color: #fff;
}

.flixer-doc-prose :deep(h3) {
	margin: 1.25rem 0 0.5rem;
	font-size: 1rem;
	font-weight: 600;
	color: var(--color-flixer-text);
}

.flixer-doc-prose :deep(p) {
	margin: 0.75rem 0;
	font-size: 0.9375rem;
	line-height: 1.7;
	color: var(--color-flixer-text);
}

.flixer-doc-prose :deep(ul),
.flixer-doc-prose :deep(ol) {
	margin: 0.75rem 0;
	padding-left: 1.5rem;
	font-size: 0.9375rem;
	line-height: 1.7;
	color: var(--color-flixer-text);
}

.flixer-doc-prose :deep(ul) {
	list-style-type: disc;
}

.flixer-doc-prose :deep(ol) {
	list-style-type: decimal;
}

.flixer-doc-prose :deep(li + li) {
	margin-top: 0.35rem;
}

.flixer-doc-prose :deep(strong) {
	font-weight: 600;
	color: #fff;
}

.flixer-doc-prose :deep(a) {
	color: var(--color-flixer-accent);
	text-decoration: underline;
	text-underline-offset: 3px;
}

.flixer-doc-prose :deep(a:hover) {
	opacity: 0.85;
}

.flixer-doc-prose :deep(code) {
	border-radius: 0.375rem;
	border: 1px solid color-mix(in srgb, var(--color-flixer-border) 60%, transparent);
	background: color-mix(in srgb, var(--color-flixer-surface) 90%, #000);
	padding: 0.125rem 0.375rem;
	font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
	font-size: 0.85em;
	color: var(--color-flixer-accent);
}

.flixer-doc-prose :deep(pre) {
	margin: 1rem 0;
	overflow-x: auto;
	border-radius: 0.75rem;
	border: 1px solid color-mix(in srgb, var(--color-flixer-border) 60%, transparent);
	background: color-mix(in srgb, var(--color-flixer-surface) 95%, #000);
	padding: 1rem;
}

.flixer-doc-prose :deep(pre code) {
	border: none;
	background: transparent;
	padding: 0;
	color: var(--color-flixer-text);
}

.flixer-doc-prose :deep(blockquote) {
	margin: 1.25rem 0;
	border-left: 3px solid var(--color-flixer-accent);
	border-radius: 0 0.5rem 0.5rem 0;
	background: color-mix(in srgb, var(--color-flixer-primary) 10%, transparent);
	padding: 0.75rem 1rem;
	font-size: 0.875rem;
	color: var(--color-flixer-text);
}

.flixer-doc-prose :deep(blockquote p) {
	margin: 0;
}

.flixer-doc-prose :deep(hr) {
	margin: 1.5rem 0;
	border: none;
	border-top: 1px solid color-mix(in srgb, var(--color-flixer-border) 60%, transparent);
}
</style>
