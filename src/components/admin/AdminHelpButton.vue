<script setup lang="ts">
import { computed, inject } from "vue";
import { ADMIN_HELP_KEY, openAdminDocPopup, toAdminDocSlug } from "./adminHelp";

const props = defineProps<{ docId?: string; title?: string }>();
const help = inject(ADMIN_HELP_KEY, null);

const resolvedHref = computed(() => {
	if (props.docId) return `/admin/docs/${encodeURIComponent(toAdminDocSlug(props.docId))}`;
	return help?.href.value ?? "";
});

const resolvedLabel = computed(() => {
	if (props.docId) return props.title ? `Open ${props.title} documentation` : "Open panel documentation";
	return help?.label.value ?? "Open documentation";
});

function handleClick() {
	if (props.docId) {
		openAdminDocPopup(props.docId);
		return;
	}
	help?.openPopup();
}
</script>

<template>
	<a
		v-if="props.docId || help"
		:href="resolvedHref"
		target="_blank"
		rel="noopener noreferrer"
		class="inline-flex size-7 items-center justify-center rounded-lg border border-flixer-border/40 bg-flixer-surface/60 text-flixer-muted transition hover:border-flixer-accent/40 hover:bg-flixer-primary/15 hover:text-flixer-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
		:title="resolvedLabel"
		:aria-label="resolvedLabel"
		@click.prevent="handleClick"
	>
		<Icon icon="lucide:help-circle" class="size-3.5" aria-hidden="true" />
	</a>
</template>
