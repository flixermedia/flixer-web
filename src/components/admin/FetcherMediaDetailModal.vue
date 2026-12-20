<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from "@kolirt/vue-modal";
import { computed, onMounted, ref } from "vue";
import { apiRequest } from "../../api";
import { notify } from "../../composables/notify";
import { catchError } from "../../utils/catchError";
import UiButton from "../ui/UiButton.vue";
import { openAdminDocPopup } from "./adminHelp";
import StatusPill from "./StatusPill.vue";

defineOptions({ modalGroup: "default" });

interface EpisodeRow {
	id: string;
	seasonNumber: number;
	episodeNumber: number;
	title: string;
	monitored?: boolean;
	hasFile: boolean;
	currentQuality: string | null;
}

interface TrackRow {
	id: string;
	albumId: string;
	trackNumber: number;
	title: string;
	monitored?: boolean;
	hasFile: boolean;
	currentQuality: string | null;
}

interface ScoredReleaseRow {
	candidate: {
		guid: string;
		title: string;
		sizeBytes: number;
		seeders?: number;
		protocol: string;
		indexerId: string;
		downloadUrl: string;
		magnetUrl?: string;
		infoHash?: string;
	};
	allowed: boolean;
	customFormatScore: number;
	parsed?: { quality?: string };
}

const props = defineProps<{
	mediaId: string;
	mediaType: "movie" | "series" | "music" | "book";
	title: string;
	year: number | null;
	initialPicker?: boolean;
}>();

const { close, confirm } = useModalContext<boolean>();
const loading = ref(true);
const episodes = ref<EpisodeRow[]>([]);
const tracks = ref<TrackRow[]>([]);
const mediaMonitored = ref(true);
const qualityProfileId = ref<string>("");
const profiles = ref<Array<{ id: string; name: string; mediaType: string }>>([]);
const picker = ref<{ episodeId?: string; trackId?: string; albumId?: string; label: string; results: ScoredReleaseRow[]; loading: boolean } | null>(null);

const groupedSeasons = computed(() => {
	const bySeason = new Map<number, EpisodeRow[]>();
	for (const ep of episodes.value) {
		const list = bySeason.get(ep.seasonNumber) ?? [];
		list.push(ep);
		bySeason.set(ep.seasonNumber, list);
	}
	return Array.from(bySeason.entries())
		.sort((a, b) => a[0] - b[0])
		.map(([seasonNumber, eps]) => ({
			seasonNumber,
			episodes: eps,
			allMonitored: eps.every((e) => e.monitored !== false),
		}));
});

async function loadDetail() {
	loading.value = true;
	const [[err, res], [, pRes]] = await Promise.all([
		catchError(
			apiRequest<{ monitored?: boolean; qualityProfileId?: string | null; episodes?: EpisodeRow[]; tracks?: TrackRow[] }>({
				method: "GET",
				url: `/admin/fetcher/media/${props.mediaId}`,
			}),
		),
		catchError(apiRequest<Array<{ id: string; name: string; mediaType: string }>>({ method: "GET", url: "/admin/fetcher/profiles" })),
	]);
	loading.value = false;
	if (err) {
		notify.error("Failed to load tracked items.");
		return;
	}
	mediaMonitored.value = res?.data?.monitored !== false;
	qualityProfileId.value = res?.data?.qualityProfileId ?? "";
	episodes.value = res?.data?.episodes ?? [];
	tracks.value = res?.data?.tracks ?? [];
	profiles.value = (pRes?.data ?? []).filter((p) => p.mediaType === props.mediaType);
}

async function updateMediaMeta(patch: { monitored?: boolean; qualityProfileId?: string | null }) {
	const [err] = await catchError(
		apiRequest({ method: "PATCH", url: `/admin/fetcher/media/${props.mediaId}`, data: patch }),
	);
	if (err) {
		notify.error("Failed to update media settings.");
		return;
	}
	if (typeof patch.monitored === "boolean") mediaMonitored.value = patch.monitored;
	if (patch.qualityProfileId !== undefined) qualityProfileId.value = patch.qualityProfileId ?? "";
	notify.success("Media settings updated.");
}

async function toggleSeasonMonitor(seasonNumber: number, monitored: boolean) {
	const [err] = await catchError(
		apiRequest({ method: "PATCH", url: `/admin/fetcher/media/${props.mediaId}/seasons/${seasonNumber}`, data: { monitored } }),
	);
	if (err) {
		notify.error("Failed to update season monitoring.");
		return;
	}
	for (const ep of episodes.value) {
		if (ep.seasonNumber === seasonNumber) ep.monitored = monitored;
	}
}

async function toggleEpisodeMonitor(ep: EpisodeRow) {
	const next = ep.monitored === false;
	const [err] = await catchError(
		apiRequest({ method: "PATCH", url: `/admin/fetcher/media/${props.mediaId}/episodes/${ep.id}`, data: { monitored: next } }),
	);
	if (err) {
		notify.error("Failed to update episode monitoring.");
		return;
	}
	ep.monitored = next;
}

async function toggleTrackMonitor(tr: TrackRow) {
	const next = tr.monitored === false;
	const [err] = await catchError(
		apiRequest({ method: "PATCH", url: `/admin/fetcher/media/${props.mediaId}/tracks/${tr.id}`, data: { monitored: next } }),
	);
	if (err) {
		notify.error("Failed to update track monitoring.");
		return;
	}
	tr.monitored = next;
}

async function openPicker(opts: { episodeId?: string; trackId?: string; albumId?: string; label: string }) {
	picker.value = { ...opts, results: [], loading: true };
	const url = opts.episodeId
		? `/admin/fetcher/media/${props.mediaId}/episodes/${opts.episodeId}/search`
		: opts.trackId
			? `/admin/fetcher/media/${props.mediaId}/tracks/${opts.trackId}/search`
			: `/admin/fetcher/media/${props.mediaId}/search`;
	const [err, res] = await catchError(apiRequest<ScoredReleaseRow[]>({ method: "POST", url }));
	if (!picker.value) return;
	picker.value.loading = false;
	if (err) {
		notify.error("Release search failed.");
		return;
	}
	picker.value.results = (res?.data ?? []).slice(0, 15);
}

async function grabRelease(row: ScoredReleaseRow) {
	if (!picker.value) return;
	const [err] = await catchError(
		apiRequest({
			method: "POST",
			url: "/admin/fetcher/downloads/grab",
			data: {
				mediaId: props.mediaId,
				episodeId: picker.value.episodeId ?? null,
				albumId: picker.value.albumId ?? null,
				trackId: picker.value.trackId ?? null,
				candidate: row.candidate,
				quality: row.parsed?.quality ?? null,
				customFormatScore: row.customFormatScore,
			},
		}),
	);
	if (err) {
		notify.error("Failed to grab release.");
		return;
	}
	notify.success(`Queued: ${row.candidate.title}`);
	picker.value = null;
	confirm(true);
}

const customLinkUrl = ref("");
const queuingCustom = ref(false);

async function grabCustomLink() {
	if (!picker.value || !customLinkUrl.value.trim()) return;
	queuingCustom.value = true;
	const [err] = await catchError(
		apiRequest({
			method: "POST",
			url: "/admin/fetcher/downloads/custom",
			data: {
				url: customLinkUrl.value.trim(),
				mediaId: props.mediaId,
				episodeId: picker.value.episodeId ?? undefined,
				albumId: picker.value.albumId ?? undefined,
				trackId: picker.value.trackId ?? undefined,
			},
		}),
	);
	queuingCustom.value = false;
	if (err) {
		notify.error("Failed to queue custom link.");
		return;
	}
	notify.success(`Queued custom link for ${picker.value.label}`);
	customLinkUrl.value = "";
	picker.value = null;
	confirm(true);
}

onMounted(async () => {
	if (props.initialPicker) {
		loading.value = false;
		await openPicker({ label: props.title });
	} else {
		await loadDetail();
	}
});
</script>

<template>
	<ModalRoot class="flex items-center justify-center p-4">
		<ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col rounded-xl border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
			<header class="flixer-modal-header flex items-start justify-between gap-3">
				<div>
					<ModalTitle class="text-lg font-semibold">
						{{ title }} <span v-if="year" class="text-flixer-muted">({{ year }})</span>
					</ModalTitle>
					<ModalDescription class="mt-1 text-xs text-flixer-muted">
						{{ picker ? `Releases for ${picker.label}` : mediaType === "series" ? "Tracked Episodes" : mediaType === "music" ? "Tracked Tracks" : "Release Picker" }}
					</ModalDescription>
				</div>
				<div class="flex items-center gap-2">
					<UiButton v-if="picker && (mediaType === 'series' || mediaType === 'music') && !initialPicker" size="xs" variant="secondary" @click="picker = null">
						← Back
					</UiButton>
					<a
						href="/admin/docs/fetcherQueue"
						target="_blank"
						rel="noopener noreferrer"
						class="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border border-flixer-border/40 bg-flixer-surface/60 text-flixer-muted transition hover:border-flixer-accent/40 hover:bg-flixer-primary/15 hover:text-flixer-accent"
						title="Open Downloads & Queue documentation"
						aria-label="Open Downloads & Queue documentation"
						@click.prevent="openAdminDocPopup('fetcherQueue')"
					>
						<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5m0 4h.01" /></svg>
					</a>
				</div>
			</header>

			<div v-if="!picker && !loading" class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3.5 py-2 text-xs">
				<button
					type="button"
					class="rounded px-2.5 py-1 font-semibold transition"
					:class="mediaMonitored ? 'bg-flixer-primary/20 text-flixer-accent' : 'bg-white/5 text-flixer-muted'"
					@click="updateMediaMeta({ monitored: !mediaMonitored })"
				>
					{{ mediaMonitored ? "Monitored" : "Unmonitored" }}
				</button>
				<label class="flex items-center gap-2 text-flixer-muted">
					<span>Quality Profile</span>
					<select
						:value="qualityProfileId"
						class="h-7 rounded border border-flixer-border bg-flixer-background px-2 text-xs text-flixer-text"
						@change="updateMediaMeta({ qualityProfileId: ($event.target as HTMLSelectElement).value || null })"
					>
						<option value="">Default</option>
						<option v-for="p in profiles" :key="p.id" :value="p.id">{{ p.name }}</option>
					</select>
				</label>
			</div>

			<div class="mt-4 flex-1 overflow-y-auto pr-1">
				<template v-if="picker">
					<form class="mb-3 flex flex-wrap gap-2" @submit.prevent="grabCustomLink">
						<input
							v-model="customLinkUrl"
							type="text"
							placeholder="Or paste custom magnet:? / .torrent / .nzb link for this item..."
							class="h-8 min-w-[240px] flex-1 rounded border border-flixer-border bg-flixer-background px-3 text-xs text-flixer-text placeholder:text-flixer-muted focus:border-flixer-accent focus:outline-none"
						/>
						<UiButton type="submit" size="xs" variant="primary" :disabled="queuingCustom || !customLinkUrl.trim()">
							{{ queuingCustom ? "Queuing…" : "Queue Link" }}
						</UiButton>
					</form>
					<p v-if="picker.loading" class="py-8 text-center text-xs text-flixer-muted">Searching trackers...</p>
					<p v-else-if="picker.results.length === 0" class="py-8 text-center text-xs text-flixer-muted">No matching releases found.</p>
					<ul v-else class="divide-y divide-flixer-border/40 rounded-xl border border-flixer-border/60 bg-flixer-background/40">
						<li v-for="r in picker.results" :key="r.candidate.guid" class="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
							<div class="min-w-0 flex-1">
								<p class="truncate font-medium text-flixer-text">{{ r.candidate.title }}</p>
								<p class="mt-0.5 font-mono text-[11px] text-flixer-muted">
									{{ r.parsed?.quality ?? "Unknown" }} · {{ Math.round((r.candidate.sizeBytes || 0) / 1048576) }} MB · {{ r.candidate.seeders ?? 0 }} seeders
								</p>
							</div>
							<UiButton size="xs" variant="primary" @click="grabRelease(r)">Grab</UiButton>
						</li>
					</ul>
				</template>

				<template v-else>
					<p v-if="loading" class="py-8 text-center text-xs text-flixer-muted">Loading...</p>
					<div v-else-if="mediaType === 'series'" class="space-y-3">
						<p v-if="episodes.length === 0" class="rounded-xl border border-flixer-border/60 bg-flixer-background/40 px-4 py-6 text-center text-xs text-flixer-muted">
							No episodes tracked yet.
						</p>
						<div
							v-for="season in groupedSeasons"
							:key="season.seasonNumber"
							class="overflow-hidden rounded-xl border border-flixer-border/60 bg-flixer-background/40"
						>
							<div class="flex items-center justify-between gap-2 border-b border-flixer-border/50 bg-white/[0.03] px-4 py-2 text-xs">
								<span class="font-semibold text-flixer-text">Season {{ String(season.seasonNumber).padStart(2, "0") }}</span>
								<button
									type="button"
									class="rounded px-2 py-0.5 text-[11px] font-semibold transition"
									:class="season.allMonitored ? 'bg-flixer-primary/20 text-flixer-accent' : 'bg-white/5 text-flixer-muted'"
									@click="toggleSeasonMonitor(season.seasonNumber, !season.allMonitored)"
								>
									{{ season.allMonitored ? "Monitored" : "Monitor Season" }}
								</button>
							</div>
							<ul class="divide-y divide-flixer-border/40">
								<li v-for="ep in season.episodes" :key="ep.id" class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
									<div class="flex min-w-0 items-center gap-2">
										<button
											type="button"
											class="rounded px-1.5 py-0.5 text-[10px] font-semibold transition"
											:class="ep.monitored !== false ? 'bg-flixer-primary/20 text-flixer-accent' : 'bg-white/5 text-flixer-muted'"
											:title="ep.monitored !== false ? 'Monitored (click to unmonitor)' : 'Unmonitored (click to monitor)'"
											@click="toggleEpisodeMonitor(ep)"
										>
											{{ ep.monitored !== false ? "Monitored" : "Ignored" }}
										</button>
										<span class="font-mono text-flixer-muted">S{{ String(ep.seasonNumber).padStart(2, "0") }}E{{ String(ep.episodeNumber).padStart(2, "0") }}</span>
										<span class="truncate text-flixer-text">{{ ep.title }}</span>
										<StatusPill :tone="ep.hasFile ? 'good' : 'neutral'">{{ ep.hasFile ? (ep.currentQuality ?? "Available") : "Missing" }}</StatusPill>
									</div>
									<UiButton size="xs" variant="secondary" @click="openPicker({ episodeId: ep.id, label: `${title} S${String(ep.seasonNumber).padStart(2, '0')}E${String(ep.episodeNumber).padStart(2, '0')}` })">
										Pick Release
									</UiButton>
								</li>
							</ul>
						</div>
					</div>
					<ul v-else-if="mediaType === 'music'" class="divide-y divide-flixer-border/40 rounded-xl border border-flixer-border/60 bg-flixer-background/40">
						<li v-for="tr in tracks" :key="tr.id" class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
							<div class="flex min-w-0 items-center gap-2">
								<button
									type="button"
									class="rounded px-1.5 py-0.5 text-[10px] font-semibold transition"
									:class="tr.monitored !== false ? 'bg-flixer-primary/20 text-flixer-accent' : 'bg-white/5 text-flixer-muted'"
									:title="tr.monitored !== false ? 'Monitored (click to unmonitor)' : 'Unmonitored (click to monitor)'"
									@click="toggleTrackMonitor(tr)"
								>
									{{ tr.monitored !== false ? "Monitored" : "Ignored" }}
								</button>
								<span class="font-mono text-flixer-muted">{{ String(tr.trackNumber).padStart(2, "0") }}</span>
								<span class="truncate text-flixer-text">{{ tr.title }}</span>
								<StatusPill :tone="tr.hasFile ? 'good' : 'neutral'">{{ tr.hasFile ? (tr.currentQuality ?? "Available") : "Missing" }}</StatusPill>
							</div>
							<UiButton size="xs" variant="secondary" @click="openPicker({ albumId: tr.albumId, trackId: tr.id, label: `${title} - ${tr.title}` })">
								Pick Release
							</UiButton>
						</li>
						<li v-if="tracks.length === 0" class="px-4 py-6 text-center text-xs text-flixer-muted">No tracks tracked yet.</li>
					</ul>
				</template>
			</div>

			<div class="flixer-modal-actions mt-4 flex justify-end">
				<UiButton type="button" variant="secondary" @click="close()">Close</UiButton>
			</div>
		</ModalContent>
	</ModalRoot>
</template>
