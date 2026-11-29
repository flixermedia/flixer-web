<script setup lang="ts">
import { Button } from "@ui-sdk/vue/button";
import { Input } from "@ui-sdk/vue/input";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import draggable from "vuedraggable";
import AuthImage from "../ui/AuthImage.vue";
import UiButton from "../ui/UiButton.vue";
import UiCheckbox from "../ui/UiCheckbox.vue";
import { useAudioPlayer, type QueueTrack } from "../../composables/useAudioPlayer";
import { useOfflineAudio } from "../../composables/useOfflineAudio";
import { notify } from "../../composables/notify";
import { formatTime } from "./formatTime";

const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const player = useAudioPlayer();
const offline = useOfflineAudio();

const savingPlaylist = ref(false);
const playlistName = ref("");
const showSaveForm = ref(false);

const orderedTracks = computed({
	get: () => player.queue.value,
	set: (nextList: QueueTrack[]) => {
		const prev = player.queue.value;
		if (nextList.length !== prev.length) return;
		for (let i = 0; i < nextList.length; i++) {
			if (nextList[i] !== prev[i]) {
				const fromIndex = prev.indexOf(nextList[i]);
				if (fromIndex >= 0) player.moveQueueItem(fromIndex, i);
				break;
			}
		}
	},
});

function playAt(index: number) {
	player.playQueue(player.queue.value, index);
}

async function onSavePlaylist() {
	if (!playlistName.value.trim() || savingPlaylist.value) return;
	savingPlaylist.value = true;
	try {
		const created = await player.saveQueueAsPlaylist(playlistName.value.trim());
		if (created) {
			notify.success(t("music.queueSaved", { name: created.name }));
			playlistName.value = "";
			showSaveForm.value = false;
		}
	} catch {
		notify.error(t("music.queueSaveFailed"));
	} finally {
		savingPlaylist.value = false;
	}
}

async function toggleOffline(track: QueueTrack) {
	if (offline.downloadProgress(track.id) !== null) return;
	if (offline.isOffline(track.id)) {
		await offline.removeOfflineTrack(track.id);
	} else {
		try {
			await offline.downloadTrack(track);
		} catch (cause) {
			console.error("[offline] download failed", cause);
			notify.error(t("music.offlineFailed"));
		}
	}
}
</script>

<template>
	<aside class="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-white/10 bg-flixer-surface/95 text-white shadow-2xl backdrop-blur-xl" role="dialog" :aria-label="t('music.queue')">
		<header class="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
			<div class="flex items-center gap-2">
				<Icon icon="lucide:list-music" class="size-5 text-flixer-accent" aria-hidden="true" />
				<h2 class="text-base font-semibold">{{ t("music.queue") }}</h2>
				<span class="rounded-full bg-white/10 px-2 py-0.5 text-xs tabular-nums text-flixer-muted">{{ player.queue.value.length }}</span>
			</div>
			<div class="flex items-center gap-1">
				<UiButton variant="ghost" size="xs" @click="showSaveForm = !showSaveForm">
					{{ t("music.saveAsPlaylist") }}
				</UiButton>
				<UiButton variant="ghost" size="xs" @click="player.clearQueue()">
					{{ t("music.clearQueue") }}
				</UiButton>
				<UiButton variant="ghost" size="icon-xs" icon="lucide:x" :aria-label="t('music.close')" @click="emit('close')" />
			</div>
		</header>

		<form v-if="showSaveForm" class="flex items-center gap-2 border-b border-white/10 bg-flixer-background/50 px-4 py-2.5" @submit.prevent="onSavePlaylist">
			<Input v-model="playlistName" type="text" :placeholder="t('music.playlistNamePlaceholder')" class="h-8 min-w-0 flex-1 rounded border border-white/15 bg-flixer-background px-3 py-1.5 text-sm text-white placeholder:text-flixer-muted" />
			<UiButton type="submit" variant="accent" size="xs" :disabled="savingPlaylist || !playlistName.trim()">
				{{ t("common.save") }}
			</UiButton>
		</form>

		<div class="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-xs">
			<UiCheckbox
				:model-value="player.musicSettings.value.autoplayRadio"
				:label="t('music.autoplayRadio')"
				@update:model-value="player.updateMusicSettings({ autoplayRadio: $event })"
			/>
			<UiButton
				v-if="player.current.value"
				variant="ghost"
				size="xs"
				icon="lucide:radio"
				class="text-flixer-accent hover:bg-transparent hover:underline"
				@click="player.startRadio({ seedTrackId: player.current.value.id }, false)"
			>
				{{ t("music.addSimilar") }}
			</UiButton>
		</div>

		<div class="min-h-0 flex-1 overflow-y-auto p-2">
			<p v-if="player.queue.value.length === 0" class="py-12 text-center text-sm text-flixer-muted">
				{{ t("music.nothingPlaying") }}
			</p>
			<draggable v-else v-model="orderedTracks" item-key="id" handle=".drag-handle" class="space-y-1">
				<template #item="{ element, index }">
					<div
						class="group flex items-center gap-2.5 rounded-md px-2 py-1.5 transition hover:bg-white/10"
						:class="player.current.value?.id === element.id ? 'bg-white/10 ring-1 ring-flixer-accent/40' : ''"
					>
						<Button type="button" class="drag-handle h-auto cursor-grab border-0 bg-transparent p-0 text-flixer-muted hover:bg-transparent hover:text-white" :aria-label="t('music.reorderTrack')">
							<Icon icon="lucide:grip-vertical" class="size-4" aria-hidden="true" />
						</Button>
						<Button type="button" class="flex h-auto min-w-0 flex-1 justify-start gap-2.5 border-0 bg-transparent p-0 text-left font-normal hover:bg-transparent" @click="playAt(index)">
							<div class="size-10 shrink-0 overflow-hidden rounded bg-flixer-background">
								<AuthImage v-if="element.art" scope="library" :item-id="element.art.itemId" :index="element.art.index" :version="element.art.version" :width="80" alt="" />
							</div>
							<div class="min-w-0 flex-1">
								<p class="truncate text-sm font-medium" :class="player.current.value?.id === element.id ? 'text-flixer-accent' : 'text-white'">{{ element.title }}</p>
								<p class="truncate text-xs text-flixer-muted">{{ element.artist ?? element.album ?? "" }}</p>
							</div>
						</Button>
						<span v-if="element.durationSeconds" class="hidden text-xs tabular-nums text-flixer-muted sm:inline">{{ formatTime(element.durationSeconds) }}</span>
						<UiButton
							variant="ghost"
							size="icon-xs"
							:class="offline.isOffline(element.id) ? 'text-flixer-accent' : ''"
							:disabled="offline.downloadProgress(element.id) !== null"
							:title="offline.isOffline(element.id) ? t('music.removeOffline') : t('music.downloadOffline')"
							@click="toggleOffline(element)"
						>
							<span v-if="offline.downloadProgress(element.id) !== null" class="size-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true"></span>
							<Icon v-else :icon="offline.isOffline(element.id) ? 'lucide:check-circle-2' : 'lucide:download'" class="size-4" aria-hidden="true" />
						</UiButton>
						<UiButton
							variant="ghost"
							size="icon-xs"
							icon="lucide:trash-2"
							class="opacity-0 group-hover:opacity-100"
							:aria-label="t('music.removeFromQueue')"
							@click="player.removeFromQueue(index)"
						/>
					</div>
				</template>
			</draggable>
		</div>
	</aside>
</template>
