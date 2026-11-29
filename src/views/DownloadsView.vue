<script setup lang="ts">
import { Button } from "@ui-sdk/vue/button";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import AuthImage from "../components/ui/AuthImage.vue";
import UiButton from "../components/ui/UiButton.vue";
import PlayerOverlay from "../components/player/PlayerOverlay.vue";
import { useAudioPlayer, type QueueTrack } from "../composables/useAudioPlayer";
import { useOfflineDownloads, type OfflineItemRecord } from "../composables/useOfflineDownloads";

const props = defineProps<{ groupKind?: string; groupId?: string }>();

const { t } = useI18n();
const router = useRouter();
const downloads = useOfflineDownloads();
const audioPlayer = useAudioPlayer();

const playingVideo = ref<{ id: string; title: string } | null>(null);
const storageUsage = ref<{ usage: number; quota: number } | null>(null);

const isDetail = computed(() => Boolean(props.groupKind && props.groupId));
const movies = computed(() => downloads.offlineItems.value.filter((i) => i.type === "movie" || i.type === "video"));
const episodes = computed(() => downloads.offlineItems.value.filter((i) => i.type === "episode"));
const tracks = computed(() => downloads.offlineItems.value.filter((i) => i.type === "track"));

interface ClusterGroup {
	id: string;
	kind: "series" | "album";
	title: string;
	subtitle: string;
	totalBytes: number;
	art: OfflineItemRecord["art"];
	items: OfflineItemRecord[];
}

const seriesClusters = computed<ClusterGroup[]>(() => {
	const map = new Map<string, ClusterGroup>();
	for (const ep of episodes.value) {
		const id = ep.seriesId ?? ep.parentId ?? ep.id;
		let group = map.get(id);
		if (!group) {
			group = {
				id,
				kind: "series",
				title: ep.seriesTitle ?? ep.title,
				subtitle: "",
				totalBytes: 0,
				art: ep.art ?? null,
				items: [],
			};
			map.set(id, group);
		}
		group.items.push(ep);
		group.totalBytes += ep.sizeBytes;
		if (!group.art && ep.art) group.art = ep.art;
	}
	return [...map.values()].map((g) => ({
		...g,
		items: [...g.items].sort((a, b) => (a.seasonNumber ?? 0) - (b.seasonNumber ?? 0) || (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0)),
	}));
});

const albumClusters = computed<ClusterGroup[]>(() => {
	const map = new Map<string, ClusterGroup>();
	for (const tr of tracks.value) {
		if (!tr.albumId) continue;
		const id = tr.albumId;
		let group = map.get(id);
		if (!group) {
			group = {
				id,
				kind: "album",
				title: tr.albumTitle ?? tr.title,
				subtitle: tr.subtitle ?? "",
				totalBytes: 0,
				art: tr.art ?? null,
				items: [],
			};
			map.set(id, group);
		}
		group.items.push(tr);
		group.totalBytes += tr.sizeBytes;
		if (!group.art && tr.art) group.art = tr.art;
	}
	return [...map.values()];
});

const looseTracks = computed(() => tracks.value.filter((tr) => !tr.albumId));

const activeGroup = computed<ClusterGroup | null>(() => {
	if (!props.groupKind || !props.groupId) return null;
	const list = props.groupKind === "series" ? seriesClusters.value : props.groupKind === "album" ? albumClusters.value : [];
	return list.find((g) => g.id === props.groupId) ?? null;
});

function formatBytes(bytes: number): string {
	if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
	if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function toQueueTrack(tr: OfflineItemRecord): QueueTrack {
	return {
		id: tr.id,
		title: tr.title,
		artist: tr.subtitle ?? null,
		artistId: null,
		album: tr.albumTitle ?? null,
		albumId: tr.albumId ?? null,
		durationSeconds: tr.durationSeconds || null,
		art: tr.art ?? null,
	};
}

function playItem(item: OfflineItemRecord, list: OfflineItemRecord[] = tracks.value) {
	if (item.type === "track") {
		const queue = list.map(toQueueTrack);
		const idx = queue.findIndex((q) => q.id === item.id);
		audioPlayer.playQueue(queue, Math.max(0, idx));
	} else {
		playingVideo.value = { id: item.id, title: item.title };
	}
}

function playGroupAll(group: ClusterGroup) {
	if (group.kind === "album" && group.items.length > 0) {
		audioPlayer.playQueue(group.items.map(toQueueTrack), 0);
	}
}

async function removeGroup(group: ClusterGroup) {
	for (const item of group.items) {
		await downloads.removeOfflineItem(item.id);
	}
	void router.replace({ name: "downloads" });
}

onMounted(async () => {
	if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
		const est = await navigator.storage.estimate().catch(() => null);
		if (est && typeof est.usage === "number" && typeof est.quota === "number") {
			storageUsage.value = { usage: est.usage, quota: est.quota };
		}
	}
});
</script>

<template>
	<main class="page-gutter pb-24 pt-28 text-white sm:pt-32">
		<template v-if="isDetail">
			<header class="mb-6 flex flex-wrap items-center justify-between gap-4">
				<div class="flex items-center gap-4">
					<UiButton variant="secondary" size="icon-lg" icon="lucide:arrow-left" :aria-label="t('common.back')" @click="router.push({ name: 'downloads' })" />
					<div v-if="activeGroup?.art" class="size-16 shrink-0 overflow-hidden rounded bg-flixer-surface">
						<AuthImage scope="library" :item-id="activeGroup.art.itemId" :index="activeGroup.art.index" :version="activeGroup.art.version" :width="128" alt="" />
					</div>
					<div>
						<h1 class="text-2xl font-bold">{{ activeGroup?.title ?? t("downloads.title") }}</h1>
						<p v-if="activeGroup" class="mt-1 text-sm text-flixer-muted">
							<span v-if="activeGroup.subtitle">{{ activeGroup.subtitle }} · </span>
							{{ activeGroup.kind === "album" ? t("downloads.trackCount", { count: activeGroup.items.length }) : t("downloads.episodeCount", { count: activeGroup.items.length }) }}
							· {{ formatBytes(activeGroup.totalBytes) }}
						</p>
					</div>
				</div>
				<div v-if="activeGroup" class="flex items-center gap-2">
					<UiButton v-if="activeGroup.kind === 'album'" variant="secondary" icon="lucide:play" class="bg-white font-bold text-flixer-background hover:bg-white/85" @click="playGroupAll(activeGroup)">
						{{ t("downloads.playAll") }}
					</UiButton>
					<UiButton variant="outline" size="sm" class="text-flixer-muted" @click="removeGroup(activeGroup)">
						{{ t("downloads.clearAll") }}
					</UiButton>
				</div>
			</header>

			<p v-if="!activeGroup" class="rounded-lg border border-white/10 bg-flixer-surface/50 py-16 text-center text-sm text-flixer-muted">
				{{ t("downloads.empty") }}
			</p>
			<div v-else class="space-y-2">
				<div v-for="item in activeGroup.items" :key="item.id" class="flex items-center gap-3 rounded-lg border border-white/10 bg-flixer-surface px-4 py-2.5">
					<Button type="button" class="flex h-auto min-w-0 flex-1 items-center justify-start gap-3 border-0 bg-transparent p-0 text-left font-normal hover:bg-transparent" @click="playItem(item, activeGroup.items)">
						<div class="grid size-8 shrink-0 place-items-center rounded bg-white/10 text-white">
							<Icon icon="lucide:play" class="size-4" aria-hidden="true" />
						</div>
						<div class="min-w-0 flex-1">
							<p class="truncate text-sm font-medium">
								<span v-if="item.seasonNumber != null && item.episodeNumber != null" class="mr-1.5 text-flixer-muted">S{{ item.seasonNumber }}E{{ item.episodeNumber }}</span>
								{{ item.title }}
							</p>
							<p class="truncate text-xs text-flixer-muted">
								{{ formatBytes(item.sizeBytes) }}
								<span v-if="item.type !== 'track'"> · {{ item.quality === "original" ? t("music.audioOriginal") : `${item.quality}p` }}</span>
							</p>
						</div>
					</Button>
					<UiButton variant="ghost" size="icon-sm" icon="lucide:trash-2" :aria-label="t('downloads.remove')" @click="downloads.removeOfflineItem(item.id)" />
				</div>
			</div>
		</template>

		<template v-else>
			<header class="mb-6 flex flex-wrap items-center justify-between gap-4">
				<div>
					<h1 class="text-2xl font-bold">{{ t("downloads.title") }}</h1>
					<p class="mt-1 text-sm text-flixer-muted">
						{{ t("downloads.usedSummary", { used: formatBytes(downloads.totalBytes.value), count: downloads.offlineItems.value.length }) }}
						<span v-if="storageUsage"> · {{ t("downloads.deviceQuota", { quota: formatBytes(storageUsage.quota) }) }}</span>
					</p>
				</div>
				<div class="flex items-center gap-2">
					<UiButton v-if="downloads.offlineItems.value.length > 0" variant="outline" size="xs" class="text-flixer-muted" @click="downloads.clearAllOffline()">
						{{ t("downloads.clearAll") }}
					</UiButton>
					<UiButton variant="secondary" size="xs" @click="router.back()">
						{{ t("common.back") }}
					</UiButton>
				</div>
			</header>

			<section v-if="downloads.activeTasks.value.length > 0" class="mb-8 space-y-2">
				<h2 class="text-sm font-semibold uppercase tracking-wider text-flixer-muted">{{ t("downloads.activeQueue") }}</h2>
				<div v-for="task in downloads.activeTasks.value" :key="task.id" class="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-flixer-surface p-3">
					<div class="min-w-0 flex-1">
						<p class="truncate text-sm font-medium">{{ task.item.title }}</p>
						<p class="text-xs text-flixer-muted">
							{{ task.status === "failed" ? (task.error || t("downloads.failed")) : task.status === "queued" ? t("downloads.queued") : task.progress >= 0 ? `${task.progress}%` : `${(task.bytesLoaded / (1024 * 1024)).toFixed(1)} MB` }}
						</p>
						<div v-if="task.status === 'downloading'" class="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
							<div class="h-full bg-flixer-accent transition-all" :class="task.progress < 0 ? 'w-1/3 animate-pulse' : ''" :style="task.progress >= 0 ? { width: `${task.progress}%` } : undefined"></div>
						</div>
					</div>
					<UiButton variant="ghost" size="icon-sm" icon="lucide:x" :aria-label="t('common.cancel')" @click="downloads.cancelDownload(task.id)" />
				</div>
			</section>

			<p v-if="downloads.offlineItems.value.length === 0 && downloads.activeTasks.value.length === 0" class="rounded-lg border border-white/10 bg-flixer-surface/50 py-16 text-center text-sm text-flixer-muted">
				{{ t("downloads.empty") }}
			</p>

			<section v-if="movies.length > 0" class="mb-8 space-y-3">
				<h2 class="text-sm font-semibold uppercase tracking-wider text-flixer-muted">{{ t("downloads.videos") }}</h2>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
					<div v-for="item in movies" :key="item.id" class="flex items-center gap-3 rounded-lg border border-white/10 bg-flixer-surface p-3">
						<Button type="button" class="flex h-auto min-w-0 flex-1 items-center justify-start gap-3 border-0 bg-transparent p-0 text-left font-normal hover:bg-transparent" @click="playItem(item)">
							<div class="h-16 w-12 shrink-0 overflow-hidden rounded bg-flixer-background">
								<AuthImage v-if="item.art" scope="library" :item-id="item.art.itemId" :index="item.art.index" :version="item.art.version" :width="96" alt="" />
							</div>
							<div class="min-w-0 flex-1">
								<p class="truncate text-sm font-semibold">{{ item.title }}</p>
								<p class="truncate text-xs text-flixer-muted">{{ item.subtitle ?? item.year ?? "" }}</p>
								<p class="mt-0.5 text-[11px] text-flixer-muted">{{ formatBytes(item.sizeBytes) }} · {{ item.quality === "original" ? t("music.audioOriginal") : `${item.quality}p` }}</p>
							</div>
						</Button>
						<UiButton variant="ghost" size="icon-sm" icon="lucide:trash-2" :aria-label="t('downloads.remove')" @click="downloads.removeOfflineItem(item.id)" />
					</div>
				</div>
			</section>

			<section v-if="seriesClusters.length > 0" class="mb-8 space-y-3">
				<h2 class="text-sm font-semibold uppercase tracking-wider text-flixer-muted">{{ t("downloads.series") }}</h2>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
					<Button
						v-for="group in seriesClusters"
						:key="group.id"
						type="button"
						class="flex h-auto w-full items-center justify-start gap-3 rounded-lg border border-white/10 bg-flixer-surface p-3 text-left font-normal transition hover:border-white/25 hover:bg-white/5"
						@click="router.push({ name: 'downloads', params: { groupKind: 'series', groupId: group.id } })"
					>
						<div class="h-16 w-12 shrink-0 overflow-hidden rounded bg-flixer-background">
							<AuthImage v-if="group.art" scope="library" :item-id="group.art.itemId" :index="group.art.index" :version="group.art.version" :width="96" alt="" />
						</div>
						<div class="min-w-0 flex-1">
							<p class="truncate text-sm font-semibold">{{ group.title }}</p>
							<p class="truncate text-xs text-flixer-muted">{{ t("downloads.episodeCount", { count: group.items.length }) }}</p>
							<p class="mt-0.5 text-[11px] text-flixer-muted">{{ formatBytes(group.totalBytes) }}</p>
						</div>
						<Icon icon="lucide:chevron-right" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
					</Button>
				</div>
			</section>

			<section v-if="albumClusters.length > 0" class="mb-8 space-y-3">
				<h2 class="text-sm font-semibold uppercase tracking-wider text-flixer-muted">{{ t("downloads.albums") }}</h2>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
					<Button
						v-for="group in albumClusters"
						:key="group.id"
						type="button"
						class="flex h-auto w-full items-center justify-start gap-3 rounded-lg border border-white/10 bg-flixer-surface p-3 text-left font-normal transition hover:border-white/25 hover:bg-white/5"
						@click="router.push({ name: 'downloads', params: { groupKind: 'album', groupId: group.id } })"
					>
						<div class="size-14 shrink-0 overflow-hidden rounded bg-flixer-background">
							<AuthImage v-if="group.art" scope="library" :item-id="group.art.itemId" :index="group.art.index" :version="group.art.version" :width="112" alt="" />
						</div>
						<div class="min-w-0 flex-1">
							<p class="truncate text-sm font-semibold">{{ group.title }}</p>
							<p v-if="group.subtitle" class="truncate text-xs text-flixer-muted">{{ group.subtitle }}</p>
							<p class="mt-0.5 text-[11px] text-flixer-muted">{{ t("downloads.trackCount", { count: group.items.length }) }} · {{ formatBytes(group.totalBytes) }}</p>
						</div>
						<Icon icon="lucide:chevron-right" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
					</Button>
				</div>
			</section>

			<section v-if="looseTracks.length > 0" class="space-y-3">
				<h2 class="text-sm font-semibold uppercase tracking-wider text-flixer-muted">{{ t("downloads.music") }}</h2>
				<div class="space-y-1.5">
					<div v-for="item in looseTracks" :key="item.id" class="flex items-center gap-3 rounded-lg border border-white/10 bg-flixer-surface px-3 py-2">
						<Button type="button" class="flex h-auto min-w-0 flex-1 items-center justify-start gap-3 border-0 bg-transparent p-0 text-left font-normal hover:bg-transparent" @click="playItem(item, looseTracks)">
							<div class="size-10 shrink-0 overflow-hidden rounded bg-flixer-background">
								<AuthImage v-if="item.art" scope="library" :item-id="item.art.itemId" :index="item.art.index" :version="item.art.version" :width="80" alt="" />
							</div>
							<div class="min-w-0 flex-1">
								<p class="truncate text-sm font-medium">{{ item.title }}</p>
								<p class="truncate text-xs text-flixer-muted">{{ item.subtitle ?? "" }}</p>
							</div>
							<span class="text-xs tabular-nums text-flixer-muted">{{ formatBytes(item.sizeBytes) }}</span>
						</Button>
						<UiButton variant="ghost" size="icon-sm" icon="lucide:trash-2" :aria-label="t('downloads.remove')" @click="downloads.removeOfflineItem(item.id)" />
					</div>
				</div>
			</section>
		</template>

		<PlayerOverlay v-if="playingVideo" :item-id="playingVideo.id" :title="playingVideo.title" @close="playingVideo = null" />
	</main>
</template>
