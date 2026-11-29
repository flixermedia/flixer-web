<script setup lang="ts">
import { Button } from "@ui-sdk/vue/button";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { AUDIO_BITRATES, ORIGINAL_AUDIO_QUALITY, useAudioPlayer } from "../../composables/useAudioPlayer";

const props = withDefaults(defineProps<{ compact?: boolean }>(), { compact: false });

const { t } = useI18n();
const player = useAudioPlayer();
const open = ref(false);
const root = ref<HTMLElement | null>(null);

const currentLabel = computed(() =>
	player.audioBitrate.value === ORIGINAL_AUDIO_QUALITY ? t("music.audioOriginal") : `${player.audioBitrate.value} kbps`,
);

function selectBitrate(value: number) {
	player.setAudioBitrate(value);
	open.value = false;
}

function onDocClick(event: MouseEvent) {
	if (open.value && root.value && !root.value.contains(event.target as Node)) {
		open.value = false;
	}
}

function onKeydown(event: KeyboardEvent) {
	if (event.key === "Escape") open.value = false;
}

onMounted(() => {
	document.addEventListener("click", onDocClick);
	window.addEventListener("keydown", onKeydown);
});
onBeforeUnmount(() => {
	document.removeEventListener("click", onDocClick);
	window.removeEventListener("keydown", onKeydown);
});
</script>

<template>
	<div ref="root" class="relative inline-flex shrink-0">
		<Button
			type="button"
			class="grid place-items-center rounded border-0 bg-transparent p-0 transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
			:class="[
				compact ? 'size-8 md:size-9' : 'size-9 bg-white/10 hover:bg-white/20',
				player.audioBitrate.value !== ORIGINAL_AUDIO_QUALITY ? 'text-flixer-accent' : 'text-white',
			]"
			:aria-label="`${t('music.audioQuality')}: ${currentLabel}`"
			:title="`${t('music.audioQuality')}: ${currentLabel}`"
			:aria-expanded="open"
			aria-haspopup="menu"
			@click="open = !open"
		>
			<Icon icon="lucide:audio-lines" class="size-4" aria-hidden="true" />
		</Button>

		<div
			v-if="open"
			role="menu"
			:aria-label="t('music.audioQuality')"
			class="absolute right-0 z-50 w-36 rounded-md border border-white/15 bg-flixer-surface p-1 text-xs text-white shadow-xl"
			:class="props.compact ? 'bottom-full mb-2' : 'top-full mt-2'"
		>
			<div class="px-2.5 py-1 text-[11px] font-semibold text-flixer-muted">{{ t("music.audioQuality") }}</div>
			<Button
				type="button"
				role="menuitemradio"
				:aria-checked="player.audioBitrate.value === ORIGINAL_AUDIO_QUALITY"
				class="flex h-auto w-full items-center justify-between rounded border-0 bg-transparent px-2.5 py-1.5 text-left font-normal transition hover:bg-white/10"
				:class="player.audioBitrate.value === ORIGINAL_AUDIO_QUALITY ? 'font-semibold text-flixer-accent' : 'text-white'"
				@click="selectBitrate(ORIGINAL_AUDIO_QUALITY)"
			>
				<span>{{ t("music.audioOriginal") }}</span>
				<Icon v-if="player.audioBitrate.value === ORIGINAL_AUDIO_QUALITY" icon="lucide:check" class="size-3.5" aria-hidden="true" />
			</Button>
			<Button
				v-for="bitrate in AUDIO_BITRATES"
				:key="bitrate"
				type="button"
				role="menuitemradio"
				:aria-checked="player.audioBitrate.value === bitrate"
				class="flex h-auto w-full items-center justify-between rounded border-0 bg-transparent px-2.5 py-1.5 text-left font-normal transition hover:bg-white/10"
				:class="player.audioBitrate.value === bitrate ? 'font-semibold text-flixer-accent' : 'text-white'"
				@click="selectBitrate(bitrate)"
			>
				<span>{{ bitrate }} kbps</span>
				<Icon v-if="player.audioBitrate.value === bitrate" icon="lucide:check" class="size-3.5" aria-hidden="true" />
			</Button>
		</div>
	</div>
</template>
