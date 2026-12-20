<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, openModal, useModalContext } from "@kolirt/vue-modal";
import { computed, onMounted, ref } from "vue";
import { apiRequest } from "../../api";
import { notify } from "../../composables/notify";
import { describeRequestError } from "../../composables/useProfile";
import { catchError } from "../../utils/catchError";
import UiButton from "../ui/UiButton.vue";
import UiSelect from "../ui/UiSelect.vue";
import { openAdminDocPopup } from "./adminHelp";
import FetcherFolderPickerModal from "./FetcherFolderPickerModal.vue";

defineOptions({ modalGroup: "default" });

interface InspectedFile {
	path: string;
	fileName: string;
	ext: string;
	sizeBytes: number;
	mediaDomainGuess: "movie" | "series" | "music" | "book";
	parsed: { season: number | null; episodes: number[]; trackNumber: number | null; quality: string };
}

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
	books?: Array<{ id: string; title: string }>;
}

interface FlixerLibraryRow {
	id: string;
	name: string;
	type: string;
	writable: boolean;
}

interface FileMappingDraft {
	file: InspectedFile;
	include: boolean;
	episodeId: string;
	trackId: string;
	quality: string;
}

const props = defineProps<{
	downloadId?: string;
	downloadTitle?: string;
	initialMediaId?: string | null;
	folderPath?: string;
}>();

const { close, confirm } = useModalContext<boolean>();

const activeFolderPath = ref(props.folderPath || "");
const files = ref<FileMappingDraft[]>([]);
const loadingFiles = ref(false);
const libraries = ref<FlixerLibraryRow[]>([]);
const selectedLibraryId = ref("");
const importMode = ref<"auto" | "move">("auto");

const searchQuery = ref("");
const searching = ref(false);
const candidates = ref<TargetCandidate[]>([]);
const targetDetail = ref<EnsureTargetDetail | null>(null);
const loadingTarget = ref(false);
const importing = ref(false);

const compatibleLibraries = computed(() => {
	const type = targetDetail.value?.media.mediaType;
	const map: Record<string, string[]> = {
		movie: ["movies", "mixed"],
		series: ["tvshows", "mixed"],
		music: ["music", "mixed"],
		book: ["books", "mixed"],
	};
	return libraries.value.filter((l) => l.writable && (!type || (map[type] ?? []).includes(l.type)));
});

const libraryOptions = computed(() => [
	{ value: "", label: "Auto-select Writable Library" },
	...compatibleLibraries.value.map((l) => ({ value: l.id, label: `${l.name} (${l.type})` })),
]);

const modeOptions = [
	{ value: "auto", label: "Hardlink / Copy (keep source)" },
	{ value: "move", label: "Move (remove source)" },
];

const episodeOptions = computed(() => [
	{ value: "", label: "Select Episode…" },
	...(targetDetail.value?.episodes ?? []).map((ep) => ({
		value: ep.id,
		label: `S${String(ep.seasonNumber).padStart(2, "0")}E${String(ep.episodeNumber).padStart(2, "0")} - ${ep.title}`,
	})),
]);

const trackOptions = computed(() => [
	{ value: "", label: "Select Track…" },
	...(targetDetail.value?.tracks ?? []).map((tr) => ({
		value: tr.id,
		label: `${String(tr.trackNumber).padStart(2, "0")} - ${tr.title}`,
	})),
]);

function applyAutoMatchGuesses() {
	const detail = targetDetail.value;
	if (!detail) return;
	for (const row of files.value) {
		if (detail.media.mediaType === "series" && detail.episodes?.length && !row.episodeId) {
			const s = row.file.parsed.season ?? 1;
			const e = row.file.parsed.episodes[0];
			if (e !== undefined) {
				const match = detail.episodes.find((ep) => ep.seasonNumber === s && ep.episodeNumber === e);
				if (match) row.episodeId = match.id;
			}
		} else if (detail.media.mediaType === "music" && detail.tracks?.length && !row.trackId) {
			const tn = row.file.parsed.trackNumber;
			if (tn !== null) {
				const match = detail.tracks.find((tr) => tr.trackNumber === tn);
				if (match) row.trackId = match.id;
			}
		}
	}
}

async function loadDownloadFiles() {
	if (!props.downloadId) return;
	loadingFiles.value = true;
	const [err, res] = await catchError(
		apiRequest<InspectedFile[]>({ method: "GET", url: `/admin/fetcher/downloads/${encodeURIComponent(props.downloadId)}/files` }),
	);
	loadingFiles.value = false;
	if (err || !res) {
		notify.error(describeRequestError(err, "Could not inspect download files"));
		return;
	}
	files.value = res.data.map((f) => ({
		file: f,
		include: true,
		episodeId: "",
		trackId: "",
		quality: f.parsed.quality || "Unknown",
	}));
	applyAutoMatchGuesses();
}

async function inspectFolder(targetPath: string) {
	if (!targetPath) return;
	activeFolderPath.value = targetPath;
	loadingFiles.value = true;
	const [err, res] = await catchError(
		apiRequest<InspectedFile[]>({
			method: "POST",
			url: "/admin/fetcher/importer/inspect",
			data: { path: targetPath },
		}),
	);
	loadingFiles.value = false;
	if (err || !res) {
		notify.error(describeRequestError(err, "Could not inspect folder"));
		return;
	}
	files.value = res.data.map((f) => ({
		file: f,
		include: true,
		episodeId: "",
		trackId: "",
		quality: f.parsed.quality || "Unknown",
	}));
	applyAutoMatchGuesses();
}

async function changeFolder() {
	const picked = await openModal<string>(FetcherFolderPickerModal, {
		props: {
			initialPath: activeFolderPath.value || undefined,
			persist: false,
			title: "Manual Import: Choose Folder",
			description: "Choose a folder inside the Default Download Folder or one of your connected shares.",
			actionLabel: "Inspect Files Here",
		},
	}).catch(() => null);
	if (picked) {
		await inspectFolder(picked);
	}
}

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
	if (err || !res) {
		notify.error(describeRequestError(err, "Could not load target media"));
		return;
	}
	targetDetail.value = res.data;
	applyAutoMatchGuesses();
}

async function runImport() {
	if (!targetDetail.value) return;
	const selected = files.value.filter((f) => f.include);
	if (selected.length === 0) {
		notify.error("Select at least one file to import");
		return;
	}
	importing.value = true;
	const tracks = targetDetail.value.tracks ?? [];
	const books = targetDetail.value.books ?? [];
	const mappings = selected.map((row) => {
		const trackObj = tracks.find((t) => t.id === row.trackId);
		return {
			sourcePath: row.file.path,
			mediaId: targetDetail.value!.media.id,
			mediaType: targetDetail.value!.media.mediaType,
			libraryId: selectedLibraryId.value || null,
			episodeId: row.episodeId || null,
			trackId: row.trackId || null,
			albumId: trackObj?.albumId || null,
			bookId: books[0]?.id || null,
			quality: row.quality || null,
			mode: importMode.value,
		};
	});

	const endpoint = props.downloadId
		? `/admin/fetcher/downloads/${encodeURIComponent(props.downloadId)}/manual-import`
		: "/admin/fetcher/importer/manual";

	const [err, res] = await catchError(
		apiRequest<{ importedPaths: string[] }>({ method: "POST", url: endpoint, data: { mappings } }),
	);
	importing.value = false;
	if (err) {
		notify.error(describeRequestError(err, "Manual import failed"));
		return;
	}
	notify.success(`Imported ${res?.data.importedPaths.length ?? selected.length} file(s)`);
	confirm(true);
}

onMounted(async () => {
	const [, libRes] = await catchError(apiRequest<FlixerLibraryRow[]>({ method: "GET", url: "/admin/fetcher/libraries" }));
	if (libRes) libraries.value = libRes.data;

	if (props.downloadId) {
		await loadDownloadFiles();
	} else if (activeFolderPath.value) {
		await inspectFolder(activeFolderPath.value);
	}

	if (props.initialMediaId) {
		loadingTarget.value = true;
		const [, detailRes] = await catchError(
			apiRequest<EnsureTargetDetail>({ method: "GET", url: `/admin/fetcher/media/${encodeURIComponent(props.initialMediaId)}` }),
		);
		loadingTarget.value = false;
		if (detailRes) {
			targetDetail.value = detailRes.data;
			applyAutoMatchGuesses();
		}
	}
	await searchTargets("");
});
</script>

<template>
	<ModalRoot class="flex items-center justify-center p-4">
		<ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-4xl flex-col rounded border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
			<header class="flixer-modal-header flex items-start justify-between gap-3">
				<div class="min-w-0">
					<ModalTitle class="shrink-0 text-lg font-semibold">
						{{ downloadTitle ? `Map Files: ${downloadTitle}` : "Manual Import & File Mapping" }}
					</ModalTitle>
					<ModalDescription class="mt-1 truncate font-mono text-xs text-flixer-muted">
						{{ activeFolderPath || "Map downloaded files to their movie, episode, track, or book in Flixer." }}
					</ModalDescription>
				</div>
				<div class="flex shrink-0 items-center gap-2">
					<UiButton v-if="!downloadId" size="xs" variant="secondary" @click="changeFolder">
						Change Folder
					</UiButton>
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
				</div>
			</header>

			<div class="mt-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
				<div class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<p class="text-xs font-semibold text-flixer-text">1. Target Flixer Counterpart</p>
						<UiButton v-if="targetDetail" size="xs" variant="outline" @click="targetDetail = null">Change Target</UiButton>
					</div>

					<div v-if="targetDetail" class="mt-2 flex flex-wrap items-center justify-between gap-3 rounded border border-flixer-accent/40 bg-flixer-primary/15 px-3 py-2 text-xs">
						<div>
							<span class="font-semibold text-flixer-text">{{ targetDetail.media.title }}</span>
							<span v-if="targetDetail.media.year" class="ml-1 text-flixer-muted">({{ targetDetail.media.year }})</span>
							<span class="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-flixer-muted">{{ targetDetail.media.mediaType }}</span>
						</div>
						<div class="flex flex-wrap gap-2">
							<UiSelect v-model="selectedLibraryId" class="min-w-[200px]" :options="libraryOptions" />
							<UiSelect v-model="importMode" class="min-w-[190px]" :options="modeOptions" />
						</div>
					</div>

					<div v-else class="mt-2">
						<div class="flex gap-2">
							<input
								v-model="searchQuery"
								type="text"
								placeholder="Search monitored media, Flixer library, or TMDB/MusicBrainz/OpenLibrary..."
								class="h-8 min-w-0 flex-1 rounded border border-flixer-border bg-flixer-background px-3 text-xs text-flixer-text placeholder:text-flixer-muted focus:border-flixer-accent focus:outline-none"
								@keydown.enter.prevent="searchTargets()"
							/>
							<UiButton type="button" size="xs" variant="secondary" :disabled="searching || loadingTarget" @click="searchTargets()">
								{{ searching ? "Searching…" : "Search" }}
							</UiButton>
						</div>
						<ul class="mt-2 max-h-36 divide-y divide-flixer-border/40 overflow-y-auto rounded border border-flixer-border/50 bg-flixer-surface/40">
							<li v-for="(c, i) in candidates" :key="`${c.source}-${c.mediaId || c.flixerId || c.externalId || i}`">
								<button
									type="button"
									class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-white/5"
									@click="selectTarget(c)"
								>
									<span class="truncate font-medium text-flixer-text">{{ c.title }} <span v-if="c.year" class="text-flixer-muted">({{ c.year }})</span></span>
									<span class="flex shrink-0 items-center gap-1.5 text-[10px] uppercase text-flixer-muted">
										<span class="rounded bg-white/10 px-1.5 py-0.5">{{ c.mediaType }}</span>
										<span class="rounded bg-flixer-primary/20 px-1.5 py-0.5 text-flixer-accent">{{ c.source }}</span>
									</span>
								</button>
							</li>
						</ul>
					</div>
				</div>

				<div class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<p class="text-xs font-semibold text-flixer-text">2. Discovered Files ({{ files.length }})</p>
					<p v-if="loadingFiles" class="py-6 text-center text-xs text-flixer-muted">Scanning files…</p>
					<p v-else-if="files.length === 0" class="py-6 text-center text-xs text-flixer-muted">No media or book files found.</p>
					<ul v-else class="mt-2 divide-y divide-flixer-border/40">
						<li v-for="row in files" :key="row.file.path" class="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
							<label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
								<input v-model="row.include" type="checkbox" class="size-3.5 rounded border-flixer-border accent-flixer-primary" />
								<div class="min-w-0">
									<p class="truncate font-mono text-flixer-text">{{ row.file.fileName }}</p>
									<p class="text-[11px] text-flixer-muted">{{ Math.round(row.file.sizeBytes / 1048576) }} MB · {{ row.file.mediaDomainGuess }}</p>
								</div>
							</label>
							<div class="flex flex-wrap items-center gap-2">
								<UiSelect
									v-if="targetDetail?.media.mediaType === 'series' && targetDetail.episodes?.length"
									v-model="row.episodeId"
									class="min-w-[220px]"
									:options="episodeOptions"
								/>
								<UiSelect
									v-else-if="targetDetail?.media.mediaType === 'music' && targetDetail.tracks?.length"
									v-model="row.trackId"
									class="min-w-[220px]"
									:options="trackOptions"
								/>
								<input
									v-model="row.quality"
									type="text"
									placeholder="Quality"
									class="h-8 w-28 rounded border border-flixer-border bg-flixer-background px-2 text-xs text-flixer-text"
								/>
							</div>
						</li>
					</ul>
				</div>

				<div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
					<UiButton type="button" variant="outline" :disabled="importing" @click="close(false)">Cancel</UiButton>
					<UiButton type="button" variant="primary" :disabled="importing || !targetDetail || files.every((f) => !f.include)" @click="runImport">
						{{ importing ? "Importing…" : "Import Mapped Files" }}
					</UiButton>
				</div>
			</div>
		</ModalContent>
	</ModalRoot>
</template>
