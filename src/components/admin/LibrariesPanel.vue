<script setup lang="ts">
import { ModalClosedError, openModal } from "@kolirt/vue-modal";
import { onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import AdminSkeleton from "./AdminSkeleton.vue";
import { deleteMediaLibrary, getIndexerStatus, listMediaLibraries, queueLibrarySegments, scanLibraryFolders, scanMediaLibrary, syncLibraryThemes, type IndexerScan, type IndexerStatus, type MediaLibrary } from "../../api";
import { confirmAction } from "../../composables/confirm";
import { notify } from "../../composables/notify";
import { useLiveTopic } from "../../composables/useLive";
import { describeRequestError } from "../../composables/useProfile";
import { catchError } from "../../utils/catchError";
import AdminSection from "./AdminSection.vue";
import LibraryModal from "./LibraryModal.vue";
import type { RescanModalResult } from "./LibraryRescanModal.vue";
import LibraryRescanModal from "./LibraryRescanModal.vue";
import MediaFolderPicker, { type PickedFolder } from "./MediaFolderPicker.vue";
import NetworkSharesSection from "./NetworkSharesSection.vue";
import MediaOrganizationPanel from "./MediaOrganizationPanel.vue";
import StatusPill from "./StatusPill.vue";
import UiButton from "../ui/UiButton.vue";

const { t } = useI18n();

const libraries = ref<MediaLibrary[]>([]);
const loading = ref(true);
const error = ref("");
const deletingId = ref<string | null>(null);
const scans = ref<Record<string, IndexerScan>>({});
const indexerReachable = ref(true);
const scanningId = ref<string | null>(null);

const LIBRARY_ICONS: Record<MediaLibrary["type"], string> = {
	movies: "lucide:film",
	tvshows: "lucide:tv",
	music: "lucide:music",
	homevideos: "lucide:video",
	books: "lucide:book-open",
	mixed: "lucide:folders",
};

function isRunning(scan?: IndexerScan) {
	return scan?.state === "scanning" || scan?.state === "indexing";
}

function applyStatus(status: IndexerStatus) {
	indexerReachable.value = status.reachable;
	scans.value = Object.fromEntries(status.scans.map((scan) => [scan.libraryId, scan]));
}

async function pollScans() {
	const [error, status] = await catchError(getIndexerStatus());
	if (error) {
		indexerReachable.value = false;
	} else {
		applyStatus(status);
	}
}

async function scan(library: MediaLibrary, force: boolean, trickplayOnly = false, options: { disableProviderLookups?: boolean; requireCompleteMatch?: boolean } = {}) {
	scanningId.value = library.id;
	try {
		const [error] = await catchError(scanMediaLibrary(library.id, force, trickplayOnly, [], options));
		if (error) {
			notify.error(describeRequestError(error, t("admin.libraries.scanError")));
		} else {
			notify.success(t(trickplayOnly ? "admin.libraries.trickplayStarted" : "admin.libraries.scanStarted"));
			await pollScans();
		}
	} finally {
		scanningId.value = null;
	}
}

function scanLabel(scan: IndexerScan) {
	return t(`admin.libraries.scanState.${scan.state}`, { done: scan.done, discovered: scan.discovered });
}

function scanPercent(scan: IndexerScan) {
	if (scan.state === "complete") return 100;
	return scan.discovered > 0 ? Math.min(100, Math.round(((scan.done + scan.failed) / scan.discovered) * 100)) : 0;
}

async function load() {
	try {
		const [requestError, result] = await catchError(listMediaLibraries());
		if (requestError) {
			error.value = describeRequestError(requestError, t("admin.libraries.loadError"));
		} else {
			libraries.value = result;
			error.value = "";
		}
	} finally {
		loading.value = false;
	}
}

async function openForm(library: MediaLibrary | null) {
	const saved = await openModal<boolean>(LibraryModal, { props: { library: library ?? undefined } }).catch(() => false);
	if (saved) await load();
}

async function openRescan(library: MediaLibrary) {
	const result = await openModal<RescanModalResult | string[]>(LibraryRescanModal, { props: { library } }).catch((): null => null);
	if (!result) return;
	const selected = Array.isArray(result) ? result : result.actions;
	const scanOpts = Array.isArray(result)
		? {}
		: {
				disableProviderLookups: result.disableProviderLookups,
				requireCompleteMatch: result.requireCompleteMatch,
			};
	if (!selected.length) return;
	if (selected.includes("scan")) {
		await scan(library, false, false, scanOpts);
		return;
	}
	if (selected.includes("full")) {
		await scan(library, true, false, scanOpts);
		return;
	}

	scanningId.value = library.id;
	try {
		const jobs = selected.filter((job) => ["images", "descriptions", "fileData", "lyrics", "hashes"].includes(job));
		const actions: Array<() => Promise<unknown>> = [];
		if (jobs.length > 0) actions.push(() => scanMediaLibrary(library.id, false, false, jobs, scanOpts));
		if (selected.includes("trickplay")) actions.push(() => scanMediaLibrary(library.id, false, true));
		if (selected.includes("themes")) actions.push(() => syncLibraryThemes(library.id));
		if (selected.includes("movieSegments")) actions.push(() => queueLibrarySegments(library.id, "movie"));
		if (selected.includes("tvSegments")) actions.push(() => queueLibrarySegments(library.id, "episode"));

		const results = await Promise.all(actions.map((action) => catchError(action())));
		const failures = results.filter(([requestError]) => requestError);
		for (const [requestError] of failures) {
			if (requestError) notify.error(describeRequestError(requestError, t("admin.libraries.rescanError")));
		}
		if (failures.length < actions.length) {
			notify.success(t("admin.libraries.rescanQueued", { count: actions.length - failures.length }));
			await pollScans();
		}
	} finally {
		scanningId.value = null;
	}
}

async function openFolderScan(library: MediaLibrary) {
	const [modalError, selected] = await catchError(openModal<PickedFolder[]>(MediaFolderPicker, { props: { library } }));
	if (modalError) {
		if (!(modalError instanceof ModalClosedError)) notify.error(describeRequestError(modalError, t("admin.libraries.browseError")));
		return;
	}
	if (!selected.length) return;
	scanningId.value = library.id;
	try {
		const [error, result] = await catchError(
			scanLibraryFolders(
				library.id,
				selected.map(({ rootId, path }) => ({ rootId, path })),
			),
		);
		if (error) notify.error(describeRequestError(error, t("admin.libraries.scanError")));
		else if (result.alreadyQueued) notify.info(t("admin.libraries.folderScanAlreadyQueued"));
		else if (result.queued) notify.success(t("admin.libraries.folderScanQueued"));
		else notify.error(t("admin.libraries.scanError"));
		await pollScans();
	} finally {
		scanningId.value = null;
	}
}

async function remove(library: MediaLibrary) {
	if (!(await confirmAction(t("admin.libraries.confirmDelete", { name: library.name }), { danger: true }))) return;
	deletingId.value = library.id;
	try {
		const [error] = await catchError(deleteMediaLibrary(library.id));
		if (error) {
			notify.error(describeRequestError(error, t("admin.libraries.deleteError")));
		} else {
			notify.success(t("admin.libraries.deleted"));
		}
	} finally {
		deletingId.value = null;
		await load();
	}
}

onMounted(() => {
	void load();
	void pollScans();
});

const live = useLiveTopic<IndexerStatus>("indexer");
watch(live.data, (status) => {
	if (status) applyStatus(status);
});
</script>

<template>
	<div class="flex flex-col gap-6">
		<NetworkSharesSection @changed="load" />
		<AdminSection :title="t('admin.libraries.title')" :description="t('admin.libraries.description')" icon="lucide:folder-heart">
			<template #actions>
				<UiButton variant="primary" size="xs" @click="openForm(null)">
					<Icon icon="lucide:plus" class="size-3.5" aria-hidden="true" />
					<span>{{ t("admin.libraries.addLibrary") }}</span>
				</UiButton>
			</template>

			<p v-if="error" role="alert" class="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ error }}</p>
			<p v-if="!indexerReachable" class="mb-3 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{{ t("admin.libraries.indexerOffline") }}</p>

			<AdminSkeleton v-if="loading && libraries.length === 0" variant="cards" />
			<ul v-else class="flex flex-col gap-3">
				<li
					v-for="lib in libraries"
					:key="lib.id"
					class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 transition hover:border-flixer-accent/40"
				>
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div class="flex min-w-0 items-center gap-3">
							<span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-flixer-primary/15 text-flixer-accent ring-1 ring-flixer-accent/20">
								<Icon :icon="LIBRARY_ICONS[lib.type] ?? 'lucide:folder'" class="size-4" aria-hidden="true" />
							</span>
							<div class="min-w-0">
								<div class="flex flex-wrap items-center gap-2">
									<p class="truncate text-sm font-semibold text-flixer-text">{{ lib.name }}</p>
									<StatusPill tone="accent">{{ t(`admin.libraries.types.${lib.type}`) }}</StatusPill>
								</div>
								<p class="mt-0.5 text-xs text-flixer-muted">{{ t("admin.dashboard.itemCount", { count: lib.folders.length }) }}</p>
							</div>
						</div>

						<div class="flex flex-wrap items-center gap-1.5">
							<UiButton variant="primary" size="xs" :disabled="!indexerReachable || scanningId === lib.id || isRunning(scans[lib.id])" @click="scan(lib, false)">{{ t("admin.libraries.scan") }}</UiButton>
							<UiButton variant="secondary" size="xs" :disabled="!indexerReachable || scanningId === lib.id || isRunning(scans[lib.id])" @click="openFolderScan(lib)">{{ t("admin.libraries.scanFolders") }}</UiButton>
							<UiButton variant="secondary" size="xs" :disabled="!indexerReachable || scanningId === lib.id || isRunning(scans[lib.id])" @click="openRescan(lib)">{{ t("admin.libraries.rescan") }}</UiButton>
							<UiButton v-if="lib.type !== 'music'" variant="secondary" size="xs" :disabled="!indexerReachable || scanningId === lib.id" @click="scan(lib, false, true)">{{ t("admin.libraries.trickplay") }}</UiButton>
							<UiButton variant="secondary" size="xs" @click="openForm(lib)">{{ t("admin.libraries.manage") }}</UiButton>
							<UiButton variant="danger" size="xs" :disabled="deletingId === lib.id" @click="remove(lib)">{{ t("admin.libraries.deleteLibrary") }}</UiButton>
						</div>
					</div>

					<div v-if="scans[lib.id]" class="mt-3 rounded-lg border border-flixer-border/60 bg-flixer-surface/60 px-3 py-2" role="status">
						<div class="flex items-center justify-between gap-2 text-xs text-flixer-muted">
							<span :class="scans[lib.id].state === 'failed' ? 'text-red-300' : ''">
								{{ scanLabel(scans[lib.id]) }}<template v-if="scans[lib.id].failed > 0"> · {{ t("admin.libraries.scanFailedItems", { failed: scans[lib.id].failed }) }}</template>
							</span>
							<span v-if="isRunning(scans[lib.id])" class="font-mono font-semibold tabular-nums text-flixer-accent">{{ scanPercent(scans[lib.id]) }}%</span>
						</div>
						<div v-if="isRunning(scans[lib.id])" class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
							<div class="h-full rounded-full bg-linear-to-r from-flixer-primary to-flixer-cyan transition-all" :style="{ width: `${scanPercent(scans[lib.id])}%` }"></div>
						</div>
					</div>

					<ul class="mt-3 divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/50 bg-flixer-surface/40 px-3">
						<li v-for="folder in lib.folders" :key="`${folder.rootId}/${folder.path}`" class="flex items-center justify-between gap-2 py-1.5 text-xs">
							<span class="flex min-w-0 items-center gap-2">
								<Icon icon="lucide:folder" class="size-3.5 shrink-0 text-flixer-muted" aria-hidden="true" />
								<span class="truncate font-mono text-flixer-muted">{{ folder.location }}</span>
							</span>
							<StatusPill v-if="!folder.available" tone="bad">{{ t("admin.libraries.unavailable") }}</StatusPill>
						</li>
					</ul>
				</li>
				<li v-if="!loading && libraries.length === 0 && !error" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t("admin.libraries.empty") }}</li>
			</ul>
		</AdminSection>
		<MediaOrganizationPanel v-if="libraries.length" :libraries="libraries" />
	</div>
</template>
