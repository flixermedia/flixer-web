<script setup lang="ts">
import { inject } from "vue";
import { ADMIN_HELP_KEY } from "./adminHelp";

const help = inject(ADMIN_HELP_KEY, null);
</script>

<template>
	<a
		v-if="help"
		:href="help.href.value"
		target="_blank"
		rel="noopener noreferrer"
		class="inline-flex size-7 items-center justify-center rounded-lg border border-flixer-border/40 bg-flixer-surface/60 text-flixer-muted transition hover:border-flixer-accent/40 hover:bg-flixer-primary/15 hover:text-flixer-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
		:title="help.label.value"
		:aria-label="help.label.value"
		@click.prevent="help.openPopup()"
	>
		<Icon icon="lucide:help-circle" class="size-3.5" aria-hidden="true" />
	</a>
</template>
