<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from "@kolirt/vue-modal";
import { computed, onMounted, ref } from "vue";
import { apiRequest } from "../../api";
import { notify } from "../../composables/notify";
import { describeRequestError } from "../../composables/useProfile";
import { catchError } from "../../utils/catchError";
import TextInput from "../ui/TextInput.vue";
import UiButton from "../ui/UiButton.vue";
import UiSelect from "../ui/UiSelect.vue";
import { openAdminDocPopup } from "./adminHelp";

defineOptions({ modalGroup: "default" });

interface TargetCandidate {
	source: "tracked" | "library" | "external";
	mediaId?: string;
	flixerId?: string;
	externalId?: string;
	mediaType: "movie" | "series" | "music" | "book";
	title: string;
	year: number | null;
	externalIds?: Record<string, unknown>;
}

interface EnsureTargetDetail {
	media: { id: string; mediaType: "movie" | "series" | "music" | "book"; title: string; year: number | null };
	episodes?: Array<{ id: string; seasonNumber: number; episodeNumber: number; title: string }>;
	tracks?: Array<{ id: string; albumId: string; trackNumber: number; title: string }>;
}

const { close, confirm } = useModalContext<boolean>();

const url = ref("");
const customTitle = ref("");
const protocol = ref<"auto" | "torrent" | "usenet">("auto");
const searchQuery = ref("");
const searching = ref(false);
const candidates = ref<TargetCandidate[]>([]);
const selectedCandidate = ref<TargetCandidate | null>(null);
const ensuredDetail = ref<EnsureTargetDetail | null>(null);
const loadingTarget = ref(false);
const selectedEpisodeId = ref("");
const selectedTrackId = ref("");
const submitting = ref(false);

const protocolOptions = [
	{ value: "auto", label: "Auto-detect (Torrent / NZB)" },
	{ value: "torrent", label: "BitTorrent (Magnet / .torrent)" },
	{ value: "usenet", label: "Usenet (.nzb)" },
];

const episodeOptions = computed(() => [
	{ value: "", label: "Whole Series / Season Pack" },
	...(ensuredDetail.value?.episodes ?? []).map((ep) => ({
		value: ep.id,
		label: `S${String(ep.seasonNumber).padStart(2, "0")}E${String(ep.episodeNumber).padStart(2, "0")} - ${ep.title}`,
	})),
]);

const trackOptions = computed(() => [
	{ value: "", label: "Whole Album / Pack" },
	...(ensuredDetail.value?.tracks ?? []).map((tr) => ({
		value: tr.id,
		label: `${String(tr.trackNumber).padStart(2, "0")} - ${tr.title}`,
	})),
]);

async function searchTargets(q = searchQuery.value) {
	searching.value = true;
	const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
	const [err, res] = await catchError(
		apiRequest<TargetCandidate[]>({ method: "GET", url: `/admin/fetcher/targets/search${qs}` }),
	);
	searching.value = false;
	if (!err && res) {
		candidates.value = res.data;
	}
}

async function selectTarget(c: TargetCandidate) {
	selectedCandidate.value = c;
	selectedEpisodeId.value = "";
	selectedTrackId.value = "";
	ensuredDetail.value = null;
	if (c.mediaType === "series" || c.mediaType === "music") {
		loadingTarget.value = true;
		const [err, res] = await catchError(
			apiRequest<EnsureTargetDetail>({
				method: "POST",
				url: "/admin/fetcher/targets/ensure",
				data: {
					mediaId: c.mediaId,
					mediaType: c.mediaType,
					title: c.title,
					year: c.year,
					externalIds: c.externalIds,
				},
			}),
		);
		loadingTarget.value = false;
		if (!err && res) {
			ensuredDetail.value = res.data;
		}
	}
}

async function submit() {
	if (!url.value.trim() || !selectedCandidate.value) return;
	submitting.value = true;

	let mediaId = ensuredDetail.value?.media.id ?? selectedCandidate.value.mediaId;
	if (!mediaId) {
		const [ensureErr, ensureRes] = await catchError(
			apiRequest<EnsureTargetDetail>({
				method: "POST",
				url: "/admin/fetcher/targets/ensure",
				data: {
					mediaType: selectedCandidate.value.mediaType,
					title: selectedCandidate.value.title,
					year: selectedCandidate.value.year,
					externalIds: selectedCandidate.value.externalIds,
				},
			}),
		);
		if (ensureErr || !ensureRes) {
			submitting.value = false;
			notify.error(describeRequestError(ensureErr, "Could not prepare target media"));
			return;
		}
		mediaId = ensureRes.data.media.id;
	}

	const trackObj = (ensuredDetail.value?.tracks ?? []).find((t) => t.id === selectedTrackId.value);
	const [err] = await catchError(
		apiRequest({
			method: "POST",
			url: "/admin/fetcher/downloads/custom",
			data: {
				url: url.value.trim(),
				title: customTitle.value.trim() || undefined,
				protocol: protocol.value === "auto" ? undefined : protocol.value,
				mediaId,
				episodeId: selectedEpisodeId.value || undefined,
				trackId: selectedTrackId.value || undefined,
				albumId: trackObj?.albumId || undefined,
			},
		}),
	);
	submitting.value = false;
	if (err) {
		notify.error(describeRequestError(err, "Failed to enqueue custom link"));
		return;
	}
	notify.success(`Queued download for ${selectedCandidate.value.title}`);
	confirm(true);
}

onMounted(() => {
	void searchTargets("");
});
</script>

<template>
	<ModalRoot class="flex items-center justify-center p-4">
		<ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col rounded border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
			<header class="flixer-modal-header flex items-start justify-between gap-3">
				<div>
					<ModalTitle class="shrink-0 text-lg font-semibold">Add Custom Torrent / Magnet / NZB Link</ModalTitle>
					<ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">
						Paste a magnet link, .torrent URL, or .nzb URL and map it to a movie, TV show, album, or book.
					</ModalDescription>
				</div>
				<a
					href="/admin/docs/fetcherQueue"
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border border-flixer-border/40 bg-flixer-surface/60 text-flixer-muted transition hover:border-flixer-accent/40 hover:bg-flixer-primary/15 hover:text-flixer-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
					title="Open Downloads & Queue documentation"
					aria-label="Open Downloads & Queue documentation"
					@click.prevent="openAdminDocPopup('fetcherQueue')"
				>
					<Icon icon="lucide:help-circle" class="size-3.5" aria-hidden="true" />
				</a>
			</header>

			<form class="flixer-modal-form mt-4" @submit.prevent="submit">
				<div class="flixer-modal-form-body gap-4">
					<TextInput
						v-model="url"
						label="Magnet / Torrent / NZB URL"
						name="customDownloadUrl"
						placeholder="magnet:?xt=urn:btih:... or https://..."
						required
						autocomplete="off"
					/>

					<div class="grid gap-4 sm:grid-cols-2">
						<TextInput
							v-model="customTitle"
							label="Release Title (optional)"
							name="customDownloadTitle"
							placeholder="Auto-detected from link if blank"
							autocomplete="off"
						/>
						<div class="block text-xs font-medium text-flixer-muted">
							<span>Protocol</span>
							<UiSelect v-model="protocol" class="mt-1.5" :options="protocolOptions" />
						</div>
					</div>

					<div class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-3.5">
						<p class="text-xs font-semibold text-flixer-text">Target Flixer Media</p>
						<div class="mt-2 flex gap-2">
							<input
								v-model="searchQuery"
								type="text"
								placeholder="Search monitored media, Flixer library, or TMDB/MusicBrainz/OpenLibrary..."
								class="h-8 min-w-0 flex-1 rounded border border-flixer-border bg-flixer-background px-3 text-xs text-flixer-text placeholder:text-flixer-muted focus:border-flixer-accent focus:outline-none"
								@keydown.enter.prevent="searchTargets()"
							/>
							<UiButton type="button" size="xs" variant="secondary" :disabled="searching" @click="searchTargets()">
								{{ searching ? "Searching…" : "Search" }}
							</UiButton>
						</div>

						<div v-if="selectedCandidate" class="mt-2.5 flex items-center justify-between gap-2 rounded border border-flixer-accent/50 bg-flixer-primary/15 px-3 py-2 text-xs">
							<div class="min-w-0">
								<span class="font-semibold text-flixer-text">{{ selectedCandidate.title }}</span>
								<span v-if="selectedCandidate.year" class="ml-1 text-flixer-muted">({{ selectedCandidate.year }})</span>
								<span class="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-flixer-muted">{{ selectedCandidate.mediaType }}</span>
							</div>
							<UiButton type="button" size="xs" variant="outline" @click="selectedCandidate = null; ensuredDetail = null">Change</UiButton>
						</div>

						<ul v-else class="mt-2 max-h-40 divide-y divide-flixer-border/40 overflow-y-auto rounded border border-flixer-border/50 bg-flixer-surface/40">
							<li v-if="candidates.length === 0" class="px-3 py-3 text-center text-xs text-flixer-muted">
								No matches found. Try searching by title above.
							</li>
							<li v-for="(c, i) in candidates" :key="`${c.source}-${c.mediaId || c.flixerId || c.externalId || i}`">
								<button
									type="button"
									class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition hover:bg-white/5"
									@click="selectTarget(c)"
								>
									<span class="min-w-0 truncate font-medium text-flixer-text">
										{{ c.title }} <span v-if="c.year" class="text-flixer-muted">({{ c.year }})</span>
									</span>
									<span class="flex shrink-0 items-center gap-1.5 text-[10px] uppercase tracking-wider text-flixer-muted">
										<span class="rounded bg-white/10 px-1.5 py-0.5">{{ c.mediaType }}</span>
										<span class="rounded bg-flixer-primary/20 px-1.5 py-0.5 text-flixer-accent">{{ c.source }}</span>
									</span>
								</button>
							</li>
						</ul>

						<div v-if="selectedCandidate?.mediaType === 'series' && ensuredDetail?.episodes?.length" class="mt-3 block text-xs font-medium text-flixer-muted">
							<span>Episode (optional)</span>
							<UiSelect v-model="selectedEpisodeId" class="mt-1.5" :options="episodeOptions" />
						</div>
						<div v-else-if="selectedCandidate?.mediaType === 'music' && ensuredDetail?.tracks?.length" class="mt-3 block text-xs font-medium text-flixer-muted">
							<span>Track (optional)</span>
							<UiSelect v-model="selectedTrackId" class="mt-1.5" :options="trackOptions" />
						</div>
						<p v-else-if="loadingTarget" class="mt-2 text-xs text-flixer-muted">Loading episodes/tracks…</p>
					</div>
				</div>

				<div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
					<UiButton type="button" variant="outline" :disabled="submitting" @click="close(false)">Cancel</UiButton>
					<UiButton type="submit" variant="primary" :disabled="submitting || !url.trim() || !selectedCandidate">
						{{ submitting ? "Queuing…" : "Download & Map" }}
					</UiButton>
				</div>
			</form>
		</ModalContent>
	</ModalRoot>
</template>
