<script setup lang="ts">
import { openModal } from "@kolirt/vue-modal";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { apiRequest } from "../../api";
import { catchError } from "../../utils/catchError";
import { notify } from "../../composables/notify";
import { useWsTunnel } from "../../composables/useWsTunnel";
import AdminSection from "./AdminSection.vue";
import FetcherCustomLinkModal from "./FetcherCustomLinkModal.vue";
import FetcherFolderPickerModal from "./FetcherFolderPickerModal.vue";
import FetcherImporterModal from "./FetcherImporterModal.vue";
import FetcherIndexerModal, { type CustomIndexerInput } from "./FetcherIndexerModal.vue";
import FetcherManualImportModal from "./FetcherManualImportModal.vue";
import FetcherMediaDetailModal from "./FetcherMediaDetailModal.vue";
import FetcherProfilesModal from "./FetcherProfilesModal.vue";
import FetcherActivityModal from "./FetcherActivityModal.vue";
import FetcherProxyModal from "./FetcherProxyModal.vue";
import StatusPill from "./StatusPill.vue";
import UiButton from "../ui/UiButton.vue";

type Section = "queue" | "indexers" | "hunting" | "libraries";

const props = withDefaults(defineProps<{ section?: Section }>(), {
	section: "queue",
});

interface TrackerDef {
	id: string;
	name: string;
	type: string;
	protocol: "module" | "cardigann";
	defaultBaseUrl?: string;
	description?: string;
	requiredSettings: Array<{ key: string; label: string; type: string; required: boolean }>;
}

interface IndexerRow {
	id: string;
	name: string;
	protocol: "torznab" | "newznab" | "rss" | "module" | "cardigann";
	baseUrl: string;
	definitionId?: string | null;
	categories?: number[];
	priority?: number;
	enabled: boolean;
	enableRss?: boolean;
	enableInteractiveSearch?: boolean;
	enableAutomaticSearch?: boolean;
	useFlaresolverr?: boolean;
	useProxy?: boolean;
	proxyUrl?: string | null;
	healthStatus: string;
}

interface DownloadRow {
	id: string;
	mediaId?: string | null;
	title: string;
	protocol: string;
	status: string;
	progress: number;
	downloadSpeed: number;
	uploadSpeed: number;
}

interface MediaRow {
	id: string;
	mediaType: "movie" | "series" | "music" | "book";
	title: string;
	year: number | null;
	monitored: boolean;
	hasFile: boolean;
	currentQuality: string | null;
	availableInFlixer?: boolean;
	flixerMediaId?: string | null;
	flixerWatchPath?: string | null;
	requestId?: string | null;
	requestStatus?: string | null;
	requestedBy?: { id: string; username: string; displayName: string | null } | null;
	requestRoute?: string | null;
	downloadStatus?: string | null;
	downloadProgress?: number | null;
}

interface HuntConfigRow {
	mediaType: string;
	enabled: boolean;
	missingBatchSize: number;
	upgradeBatchSize: number;
	cooldownHours: number;
}

interface MissingItemRow {
	key: string;
	mediaId: string;
	mediaType: "movie" | "series" | "music" | "book";
	kind: "movie" | "episode" | "track" | "series" | "music" | "book";
	title: string;
	subtitle: string;
	year: number | null;
	episodeId?: string;
	albumId?: string;
	trackId?: string;
	lastSearchedAt: string | null;
}

interface FlixerLibraryRow {
	id: string;
	name: string;
	type: string;
	readOnly: boolean;
	writable: boolean;
	folders: Array<{ location: string; available: boolean; writable: boolean; readOnly: boolean }>;
}

const loading = ref(false);
const syncingLibraries = ref(false);
const downloads = ref<DownloadRow[]>([]);
const media = ref<MediaRow[]>([]);
const indexers = ref<IndexerRow[]>([]);
const definitions = ref<TrackerDef[]>([]);
const huntConfigs = ref<HuntConfigRow[]>([]);
const missingItems = ref<MissingItemRow[]>([]);
const missingFilter = ref<"all" | "movie" | "episode" | "track" | "book">("all");
const flixerLibraries = ref<FlixerLibraryRow[]>([]);
const healthChecks = ref<Array<{ level: "warn" | "error"; message: string }>>([]);
const calendarEntries = ref<Array<{ key: string; mediaId: string; mediaType: "movie" | "series" | "music" | "book"; title: string; subtitle: string; date: string; hasFile: boolean }>>([]);
const cleanupMinutes = ref<number>(0);
const stallTimeoutMinutes = ref<number>(15);
const downloadDir = ref<string>("");
const flaresolverrEnabled = ref(false);
const flaresolverrUrl = ref("");
const proxyEnabled = ref(false);
const proxyUrl = ref("");
const proxyKind = ref<"tailscale" | "vpn" | "custom">("tailscale");

const selectedDefId = ref("1337x");
const newIndexerBaseUrl = ref("");
const newIndexerSettings = ref<Record<string, string>>({});

interface GroupedMissingRow extends MissingItemRow {
	missingCount?: number;
}

const filteredMissingItems = computed<GroupedMissingRow[]>(() => {
	const grouped: GroupedMissingRow[] = [];
	const groupMap = new Map<string, GroupedMissingRow>();

	for (const item of missingItems.value) {
		if (item.kind === "track" || item.kind === "episode") {
			const groupKind = item.kind === "track" ? "music" : "series";
			const groupKey = `${groupKind}:${item.mediaId}`;
			const existing = groupMap.get(groupKey);
			if (existing) {
				existing.missingCount = (existing.missingCount ?? 1) + 1;
				existing.subtitle = `${existing.missingCount} missing ${item.kind === "track" ? "tracks" : "episodes"}`;
			} else {
				const baseTitle = item.title.includes(" — ") ? item.title.split(" — ")[0] : item.title;
				const row: GroupedMissingRow = {
					...item,
					key: groupKey,
					kind: groupKind,
					title: baseTitle,
					subtitle: `1 missing ${item.kind === "track" ? "track" : "episode"}`,
					episodeId: undefined,
					trackId: undefined,
					missingCount: 1,
				};
				groupMap.set(groupKey, row);
				grouped.push(row);
			}
		} else {
			grouped.push(item);
		}
	}

	if (missingFilter.value === "all") return grouped;
	if (missingFilter.value === "episode") {
		return grouped.filter((item) => item.kind === "series");
	}
	if (missingFilter.value === "track") {
		return grouped.filter((item) => item.kind === "music");
	}
	return grouped.filter((item) => item.kind === missingFilter.value);
});

async function syncLibraries() {
	if (syncingLibraries.value) return;
	syncingLibraries.value = true;
	try {
		const res = await apiRequest<{ librariesSynced: number; itemsSynced: number; created: number; updated: number }>({
			method: "POST",
			url: "/admin/fetcher/libraries/sync",
		});
		notify({
			type: "success",
			message: `Synced ${res.itemsSynced} item(s) across ${res.librariesSynced} library/libraries (${res.created} added, ${res.updated} updated).`,
		});
		await loadAll();
	} catch (error) {
		notify({ type: "error", message: catchError(error) || "Failed to sync libraries." });
	} finally {
		syncingLibraries.value = false;
	}
}

function statusTone(status: string): "good" | "warn" | "bad" | "neutral" | "accent" {
	const s = status.toLowerCase();
	if (s === "healthy" || s === "completed" || s === "imported" || s === "seeding") return "good";
	if (s === "downloading" || s === "queued" || s === "importing") return "accent";
	if (s === "degraded" || s === "paused" || s === "stalled") return "warn";
	if (s === "disabled" || s === "failed") return "bad";
	return "neutral";
}

async function loadAll() {
	loading.value = true;
	const [dl, med, idx, defs, hunt, missing, libs, cleanup, stall, dlDir, solver, proxy, health, calendar] = await Promise.all([
		catchError(apiRequest<DownloadRow[]>({ method: "GET", url: "/admin/fetcher/downloads" })),
		catchError(apiRequest<MediaRow[]>({ method: "GET", url: "/admin/fetcher/media" })),
		catchError(apiRequest<IndexerRow[]>({ method: "GET", url: "/admin/fetcher/indexers" })),
		catchError(apiRequest<TrackerDef[]>({ method: "GET", url: "/admin/fetcher/indexers/definitions" })),
		catchError(apiRequest<HuntConfigRow[]>({ method: "GET", url: "/admin/fetcher/hunting/configs" })),
		catchError(apiRequest<MissingItemRow[]>({ method: "GET", url: "/admin/fetcher/hunting/missing" })),
		catchError(apiRequest<FlixerLibraryRow[]>({ method: "GET", url: "/admin/fetcher/libraries" })),
		catchError(apiRequest<{ downloadCleanupMinutes: number }>({ method: "GET", url: "/admin/fetcher/settings/cleanup" })),
		catchError(apiRequest<{ stallTimeoutMinutes: number; stallRetryEnabled: boolean }>({ method: "GET", url: "/admin/fetcher/settings/stall" })),
		catchError(apiRequest<{ downloadDir: string }>({ method: "GET", url: "/admin/fetcher/settings/download-dir" })),
		catchError(apiRequest<{ enabled: boolean; url: string }>({ method: "GET", url: "/admin/fetcher/settings/flaresolverr" })),
		catchError(apiRequest<{ enabled: boolean; url: string; kind: "tailscale" | "vpn" | "custom" }>({ method: "GET", url: "/admin/fetcher/settings/proxy" })),
		catchError(apiRequest<{ status: string; checks: Array<{ level: "warn" | "error"; message: string }> }>({ method: "GET", url: "/admin/fetcher/settings/health" })),
		catchError(apiRequest<Array<{ key: string; mediaId: string; mediaType: "movie" | "series" | "music" | "book"; title: string; subtitle: string; date: string; hasFile: boolean }>>({ method: "GET", url: "/admin/fetcher/hunting/calendar" })),
	]);
	if (!dl[0] && dl[1]) downloads.value = dl[1].data;
	if (!med[0] && med[1]) media.value = med[1].data;
	if (!idx[0] && idx[1]) indexers.value = idx[1].data;
	if (!defs[0] && defs[1]) definitions.value = defs[1].data;
	if (!hunt[0] && hunt[1]) huntConfigs.value = hunt[1].data;
	if (!missing[0] && missing[1]) missingItems.value = missing[1].data;
	if (!libs[0] && libs[1]) flixerLibraries.value = libs[1].data;
	if (!health[0] && health[1]) healthChecks.value = health[1].data.checks ?? [];
	if (!calendar[0] && calendar[1]) calendarEntries.value = calendar[1].data ?? [];
	if (!cleanup[0] && cleanup[1]) cleanupMinutes.value = cleanup[1].data.downloadCleanupMinutes ?? 0;
	if (!stall[0] && stall[1]) stallTimeoutMinutes.value = stall[1].data.stallTimeoutMinutes ?? 15;
	if (!dlDir[0] && dlDir[1]) downloadDir.value = dlDir[1].data.downloadDir ?? "";
	if (!solver[0] && solver[1]) {
		flaresolverrEnabled.value = Boolean(solver[1].data.enabled);
		flaresolverrUrl.value = solver[1].data.url ?? "";
	}
	if (!proxy[0] && proxy[1]) {
		proxyEnabled.value = Boolean(proxy[1].data.enabled);
		proxyUrl.value = proxy[1].data.url ?? "";
		proxyKind.value = proxy[1].data.kind ?? "tailscale";
	}
	loading.value = false;
}

async function saveCleanupMinutes(minutes: number) {
	cleanupMinutes.value = minutes;
	const [err] = await catchError(
		apiRequest({ method: "PATCH", url: "/admin/fetcher/settings/cleanup", data: { downloadCleanupMinutes: minutes } }),
	);
	if (err) {
		notify.error("Failed to save download disposal timing");
		return;
	}
	notify.success("Download disposal timing updated");
}

async function saveStallTimeout(minutes: number) {
	stallTimeoutMinutes.value = minutes;
	const [err] = await catchError(
		apiRequest({
			method: "PATCH",
			url: "/admin/fetcher/settings/stall",
			data: { stallTimeoutMinutes: minutes, stallRetryEnabled: minutes > 0 },
		}),
	);
	if (err) {
		notify.error("Failed to save stalled download timeout");
		return;
	}
	notify.success(minutes > 0 ? `Stalled downloads auto-cancel & retry after ${minutes}m` : "Stalled download auto-cancel disabled");
}

async function openCustomLinkModal() {
	const added = await openModal<boolean>(FetcherCustomLinkModal).catch(() => false);
	if (added) await loadAll();
}

async function openManualImportModal(dl?: DownloadRow) {
	let folderPath: string | undefined;
	if (!dl) {
		const picked = await openModal<string>(FetcherFolderPickerModal, {
			props: {
				initialPath: downloadDir.value || undefined,
				persist: false,
				title: "Manual Import: Choose Folder",
				description: "Choose a folder inside the Default Download Folder or one of your connected shares.",
				actionLabel: "Inspect Files Here",
			},
		}).catch(() => null);
		if (!picked) return;
		folderPath = picked;
	}
	const imported = await openModal<boolean>(FetcherManualImportModal, {
		props: dl
			? { downloadId: dl.id, downloadTitle: dl.title, initialMediaId: dl.mediaId ?? null }
			: { folderPath },
	}).catch(() => false);
	if (imported) await loadAll();
}

async function openDownloadFolderModal() {
	const picked = await openModal<string>(FetcherFolderPickerModal, {
		props: { initialPath: downloadDir.value || undefined },
	}).catch(() => null);
	if (picked) downloadDir.value = picked;
}

async function openImporterModal() {
	await openModal<boolean>(FetcherImporterModal).catch(() => false);
}

async function openIndexerModal(indexer?: IndexerRow) {
	const saved = await openModal<boolean>(FetcherIndexerModal, {
		props: { indexer: indexer as CustomIndexerInput | undefined },
	}).catch(() => false);
	if (saved) await loadAll();
}

async function openProxyModal(mode: "flaresolverr" | "proxy") {
	const result = await openModal<{ enabled: boolean; url: string; kind?: "tailscale" | "vpn" | "custom" }>(
		FetcherProxyModal,
		{
			props:
				mode === "flaresolverr"
					? { mode: "flaresolverr", enabled: flaresolverrEnabled.value, url: flaresolverrUrl.value }
					: { mode: "proxy", enabled: proxyEnabled.value, url: proxyUrl.value, kind: proxyKind.value },
		},
	).catch(() => null);
	if (!result) return;
	if (mode === "flaresolverr") {
		flaresolverrEnabled.value = result.enabled;
		flaresolverrUrl.value = result.url;
	} else {
		proxyEnabled.value = result.enabled;
		proxyUrl.value = result.url;
		if (result.kind) proxyKind.value = result.kind;
	}
}

async function toggleIndexerFlaresolverr(idx: IndexerRow) {
	const next = !idx.useFlaresolverr;
	const [err] = await catchError(
		apiRequest({ method: "PATCH", url: `/admin/fetcher/indexers/${idx.id}`, data: { useFlaresolverr: next } }),
	);
	if (err) {
		notify.error("Failed to update tracker FlareSolverr setting");
		return;
	}
	idx.useFlaresolverr = next;
	notify.success(next ? `FlareSolverr enabled for ${idx.name}` : `FlareSolverr disabled for ${idx.name}`);
}

async function toggleIndexerProxy(idx: IndexerRow) {
	const next = !idx.useProxy;
	const [err] = await catchError(
		apiRequest({ method: "PATCH", url: `/admin/fetcher/indexers/${idx.id}`, data: { useProxy: next } }),
	);
	if (err) {
		notify.error("Failed to update tracker VPN / Tailscale proxy setting");
		return;
	}
	idx.useProxy = next;
	notify.success(next ? `VPN / Tailscale proxy enabled for ${idx.name}` : `VPN / Tailscale proxy disabled for ${idx.name}`);
}

async function addIndexerModule() {
	const def = selectedDef.value;
	if (!def) return;
	const [err] = await catchError(
		apiRequest({
			method: "POST",
			url: "/admin/fetcher/indexers",
			data: {
				name: def.name,
				protocol: def.protocol,
				definitionId: def.id,
				baseUrl: newIndexerBaseUrl.value.trim() || def.defaultBaseUrl || "",
				settings: { ...newIndexerSettings.value },
			},
		}),
	);
	if (err) return notify.error("Failed to add tracker module.");
	newIndexerBaseUrl.value = "";
	newIndexerSettings.value = {};
	notify.success(`${def.name} activated.`);
	await loadAll();
}

async function testIndexer(id: string) {
	const [err, res] = await catchError(
		apiRequest<{ ok: boolean; count: number; error?: string }>({ method: "POST", url: `/admin/fetcher/indexers/${id}/test` }),
	);
	if (err || !res?.data?.ok) return notify.error(res?.data?.error || "Tracker test failed.");
	notify.success(`Tracker OK (${res.data.count} results).`);
	await loadAll();
}

async function openMediaDetail(m: MediaRow, initialPicker = false) {
	const grabbed = await openModal<boolean>(FetcherMediaDetailModal, {
		props: {
			mediaId: m.id,
			mediaType: m.mediaType,
			title: m.title,
			year: m.year,
			initialPicker,
		},
	}).catch(() => false);
	if (grabbed) await loadAll();
}

async function searchMedia(id: string) {
	const [err] = await catchError(apiRequest({ method: "POST", url: `/admin/fetcher/media/${id}/search` }));
	if (err) return notify.error("Search failed.");
	notify.success("Search triggered.");
}

async function openProfilesModal() {
	await openModal(FetcherProfilesModal).catch(() => false);
	await loadAll();
}

async function openActivityModal() {
	await openModal(FetcherActivityModal).catch(() => false);
	await loadAll();
}

const editingHunt = ref<{ mediaType: string; missingBatchSize: number; upgradeBatchSize: number; cooldownHours: number } | null>(null);

function startEditHunt(cfg: HuntConfigRow) {
	editingHunt.value = {
		mediaType: cfg.mediaType,
		missingBatchSize: cfg.missingBatchSize,
		upgradeBatchSize: cfg.upgradeBatchSize,
		cooldownHours: cfg.cooldownHours,
	};
}

async function saveHuntConfig() {
	if (!editingHunt.value) return;
	const { mediaType, missingBatchSize, upgradeBatchSize, cooldownHours } = editingHunt.value;
	const [err] = await catchError(
		apiRequest({
			method: "PATCH",
			url: `/admin/fetcher/hunting/configs/${encodeURIComponent(mediaType)}`,
			data: {
				missingBatchSize: Math.max(1, Number(missingBatchSize) || 1),
				upgradeBatchSize: Math.max(1, Number(upgradeBatchSize) || 1),
				cooldownHours: Math.max(1, Number(cooldownHours) || 1),
			},
		}),
	);
	if (err) {
		notify.error("Failed to update automation config.");
		return;
	}
	notify.success(`${mediaType} automation updated.`);
	editingHunt.value = null;
	await loadAll();
}

async function toggleHuntConfig(cfg: HuntConfigRow) {
	const next = !cfg.enabled;
	const [err] = await catchError(
		apiRequest({ method: "PATCH", url: `/admin/fetcher/hunting/configs/${encodeURIComponent(cfg.mediaType)}`, data: { enabled: next } }),
	);
	if (err) {
		notify.error("Failed to update automation setting");
		return;
	}
	cfg.enabled = next;
	notify.success(`${cfg.mediaType} automation ${next ? "enabled" : "paused"}`);
}

async function openMissingPicker(item: MissingItemRow) {
	const grabbed = await openModal<boolean>(FetcherMediaDetailModal, {
		props: {
			mediaId: item.mediaId,
			mediaType: item.mediaType,
			title: item.title,
			year: item.year,
			initialPicker: {
				episodeId: item.episodeId,
				albumId: item.albumId,
				trackId: item.trackId,
			},
		},
	}).catch(() => false);
	if (grabbed) await loadAll();
}

async function openMissingMap(item: MissingItemRow) {
	const picked = await openModal<string>(FetcherFolderPickerModal, {
		props: {
			initialPath: downloadDir.value || undefined,
			persist: false,
			title: `Map File for ${item.title}`,
			description: "Choose a folder inside the Default Download Folder or one of your connected shares.",
			actionLabel: "Inspect Files Here",
		},
	}).catch(() => null);
	if (!picked) return;
	const imported = await openModal<boolean>(FetcherManualImportModal, {
		props: { folderPath: picked, initialMediaId: item.mediaId },
	}).catch(() => false);
	if (imported) await loadAll();
}

async function searchMissingItem(item: MissingItemRow) {
	const url = item.episodeId
		? `/admin/fetcher/media/${item.mediaId}/episodes/${item.episodeId}/search`
		: item.trackId
			? `/admin/fetcher/media/${item.mediaId}/tracks/${item.trackId}/search`
			: `/admin/fetcher/media/${item.mediaId}/search`;
	const [err, res] = await catchError(apiRequest<{ grabbed?: boolean; release?: string }>({ method: "POST", url }));
	if (err) {
		notify.error("Search failed");
		return;
	}
	if (res?.data.grabbed) {
		notify.success(`Queued: ${res.data.release ?? item.title}`);
		await loadAll();
	} else {
		notify.info(`No matching release found for ${item.title}`);
	}
}

async function runHunt(mode: "missing" | "upgrade") {
	const [err] = await catchError(apiRequest({ method: "POST", url: "/admin/fetcher/hunting/run", data: { mode } }));
	if (err) return notify.error("Hunt cycle failed.");
	notify.success(`Triggered ${mode} hunt cycle.`);
	await loadAll();
}

let unsubDownloads: (() => void) | null = null;
let unsubMedia: (() => void) | null = null;

onMounted(() => {
	void loadAll();
	if (props.section === "queue") {
		unsubDownloads = useWsTunnel().subscribe("fetcher:downloads", (payload) => {
			const msg = payload as { type?: string; downloads?: DownloadRow[] } | null;
			if (msg?.type === "snapshot" && Array.isArray(msg.downloads)) {
				downloads.value = msg.downloads;
			}
		});
		unsubMedia = useWsTunnel().subscribe("fetcher:media", (payload) => {
			const msg = payload as { type?: string; media?: MediaRow[] } | null;
			if (msg?.type === "snapshot" && Array.isArray(msg.media)) {
				media.value = msg.media;
			}
		});
	}
});

onBeforeUnmount(() => {
	unsubDownloads?.();
	unsubDownloads = null;
	unsubMedia?.();
	unsubMedia = null;
});
</script>

<template>
	<div class="flex flex-col gap-6">
		<div
			v-if="healthChecks.length > 0"
			class="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
		>
			<p class="font-semibold text-amber-100">System Health Notice</p>
			<ul class="mt-1 list-disc space-y-0.5 pl-4">
				<li v-for="(chk, idx) in healthChecks" :key="idx">{{ chk.message }}</li>
			</ul>
		</div>

		<template v-if="props.section === 'queue'">
			<AdminSection
				title="Download Queue"
				description="Active BitTorrent and Usenet transfers managed by Flixer Fetcher."
				icon="lucide:download-cloud"
				doc-id="fetcherDownloadQueue"
			>
				<template #actions>
					<UiButton variant="primary" size="xs" @click="openCustomLinkModal">+ Add Link</UiButton>
					<UiButton variant="secondary" size="xs" @click="openManualImportModal()">Manual Import</UiButton>
					<UiButton variant="secondary" size="xs" @click="openActivityModal">History &amp; Blocklist</UiButton>
					<UiButton variant="secondary" size="xs" @click="openImporterModal">Settings</UiButton>
					<UiButton variant="secondary" size="xs" :disabled="loading" @click="loadAll">Refresh</UiButton>
					<StatusPill tone="accent">{{ downloads.length }}</StatusPill>
				</template>

				<p v-if="downloads.length === 0" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4 py-6 text-center text-xs text-flixer-muted">
					No active or recent downloads.
				</p>
				<ul v-else class="divide-y divide-flixer-border/50 overflow-hidden rounded-xl border border-flixer-border/70 bg-flixer-background/40">
					<li v-for="dl in downloads" :key="dl.id" class="flex flex-col gap-3 px-4 py-3 transition hover:bg-white/[0.02] sm:flex-row sm:items-center sm:justify-between">
						<div class="min-w-0 flex-1">
							<h3 class="truncate text-sm font-semibold text-flixer-text">{{ dl.title }}</h3>
							<div class="mt-1 flex flex-wrap items-center gap-2">
								<StatusPill :tone="statusTone(dl.status)">{{ dl.status }}</StatusPill>
								<span class="font-mono text-xs text-flixer-muted">
									{{ dl.protocol }} · {{ dl.progress.toFixed(1) }}%
									<template v-if="dl.status === 'downloading' && dl.downloadSpeed > 0">
										· {{ (dl.downloadSpeed / 1048576).toFixed(2) }} MB/s
									</template>
								</span>
							</div>
							<div v-if="dl.status === 'downloading' || dl.status === 'importing'" class="mt-2 h-1.5 max-w-md overflow-hidden rounded-full bg-white/10">
								<div class="h-full rounded-full bg-linear-to-r from-flixer-primary to-flixer-cyan transition-all" :style="{ width: `${Math.min(100, Math.max(0, dl.progress))}%` }" />
							</div>
						</div>
						<div class="flex shrink-0 flex-wrap items-center gap-1.5">
							<UiButton v-if="dl.status === 'completed' || dl.status === 'seeding' || dl.status === 'failed'" size="xs" variant="secondary" @click="openManualImportModal(dl)">Map Files</UiButton>
							<UiButton size="xs" variant="secondary" @click="apiRequest({ method: 'POST', url: `/admin/fetcher/downloads/${dl.id}/${dl.status === 'paused' ? 'resume' : 'pause'}` }).then(loadAll)">
								{{ dl.status === 'paused' ? 'Resume' : 'Pause' }}
							</UiButton>
							<UiButton size="xs" variant="danger" @click="apiRequest({ method: 'DELETE', url: `/admin/fetcher/downloads/${dl.id}?deleteFiles=true` }).then(loadAll)">Remove</UiButton>
						</div>
					</li>
				</ul>
			</AdminSection>

			<AdminSection
				title="Monitored Media"
				description="Approved media requests currently tracked and searched by Flixer Fetcher."
				icon="lucide:list-video"
				doc-id="fetcherMonitoredMedia"
			>
				<template #actions>
					<StatusPill tone="neutral">{{ media.length }}</StatusPill>
					<UiButton variant="secondary" size="xs" :disabled="syncingLibraries" @click="syncLibraries">{{ syncingLibraries ? 'Syncing…' : 'Sync Libraries' }}</UiButton>
					<router-link :to="{ name: 'admin', query: { tab: 'requests' } }">
						<UiButton variant="secondary" size="xs">Manage in Requests →</UiButton>
					</router-link>
				</template>

				<p v-if="media.length === 0" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4 py-6 text-center text-xs text-flixer-muted">
					No monitored media yet. Approved requests from Requests will appear here automatically.
				</p>
				<ul v-else class="divide-y divide-flixer-border/50 overflow-hidden rounded-xl border border-flixer-border/70 bg-flixer-background/40">
					<li v-for="m in media" :key="m.id" class="px-4 py-3 transition hover:bg-white/[0.02]">
						<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
							<div class="min-w-0 flex-1">
								<h3 class="truncate text-sm font-semibold text-flixer-text">
									{{ m.title }} <span v-if="m.year" class="text-flixer-muted">({{ m.year }})</span>
								</h3>
								<div class="mt-1 flex flex-wrap items-center gap-2">
									<span class="text-xs uppercase tracking-wider text-flixer-muted">{{ m.mediaType }}</span>
									<StatusPill :tone="m.hasFile ? 'good' : 'accent'">
										{{ m.hasFile ? (m.currentQuality ?? 'Available') : 'Wanted' }}
									</StatusPill>
									<StatusPill :tone="m.availableInFlixer ? 'good' : m.downloadStatus === 'downloading' ? 'accent' : 'neutral'">
										{{
											m.availableInFlixer
												? 'Available in Flixer'
												: m.downloadStatus === 'downloading' && m.downloadProgress != null
													? `Downloading ${m.downloadProgress.toFixed(1)}%`
													: 'Not in Flixer'
										}}
									</StatusPill>
									<span v-if="m.requestedBy" class="text-xs text-flixer-muted">
										Requested by {{ m.requestedBy.displayName || m.requestedBy.username }}
									</span>
								</div>
							</div>
							<div class="flex shrink-0 flex-wrap items-center gap-1.5">
								<UiButton v-if="m.mediaType === 'series' || m.mediaType === 'music'" size="xs" variant="secondary" @click="openMediaDetail(m, false)">
									{{ m.mediaType === 'series' ? 'Episodes' : 'Tracks' }}
								</UiButton>
								<router-link v-if="m.availableInFlixer && m.flixerWatchPath" :to="m.flixerWatchPath">
									<UiButton size="xs" variant="primary">Open in Flixer</UiButton>
								</router-link>
								<router-link v-if="m.requestRoute" :to="m.requestRoute">
									<UiButton size="xs" variant="secondary">View Request</UiButton>
								</router-link>
								<UiButton size="xs" variant="secondary" @click="openMediaDetail(m, true)">Pick Release</UiButton>
								<UiButton size="xs" variant="secondary" @click="searchMedia(m.id)">Search</UiButton>
								<UiButton size="xs" variant="danger" @click="apiRequest({ method: 'DELETE', url: `/admin/fetcher/media/${m.id}` }).then(loadAll)">Remove</UiButton>
							</div>
						</div>
					</li>
				</ul>
			</AdminSection>

			<AdminSection
				title="Upcoming &amp; Release Calendar"
				description="Scheduled air dates and release dates for monitored episodes, albums, and books."
				icon="lucide:calendar"
				doc-id="fetcherCalendar"
			>
				<template #actions>
					<StatusPill tone="neutral">{{ calendarEntries.length }}</StatusPill>
				</template>
				<p v-if="calendarEntries.length === 0" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4 py-6 text-center text-xs text-flixer-muted">
					No dated releases found in tracked media.
				</p>
				<ul v-else class="divide-y divide-flixer-border/50 overflow-hidden rounded-xl border border-flixer-border/70 bg-flixer-background/40">
					<li v-for="entry in calendarEntries.slice(0, 20)" :key="entry.key" class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
						<div class="min-w-0 flex-1">
							<p class="truncate font-semibold text-flixer-text">{{ entry.title }}</p>
							<p class="mt-0.5 text-[11px] text-flixer-muted">{{ entry.subtitle }} · {{ entry.date }}</p>
						</div>
						<StatusPill :tone="entry.hasFile ? 'good' : 'neutral'">{{ entry.hasFile ? "Available" : "Missing" }}</StatusPill>
					</li>
				</ul>
			</AdminSection>
		</template>

		<AdminSection
			v-if="props.section === 'indexers'"
			title="Modular Trackers & Indexers"
			description="Activate individual public or private tracker modules; each module only runs when configured."
			icon="lucide:radar"
			doc-id="fetcherTrackers"
		>
			<template #actions>
				<UiButton variant="primary" size="xs" @click="openIndexerModal()">+ Custom Tracker</UiButton>
				<UiButton variant="secondary" size="xs" @click="openProxyModal('flaresolverr')">
					FlareSolverr{{ flaresolverrEnabled ? " · On" : "" }}
				</UiButton>
				<UiButton variant="secondary" size="xs" @click="openProxyModal('proxy')">
					VPN / Tailscale{{ proxyEnabled ? " · On" : "" }}
				</UiButton>
				<UiButton variant="secondary" size="xs" :disabled="loading" @click="loadAll">Refresh</UiButton>
				<StatusPill tone="accent">{{ indexers.length }}</StatusPill>
			</template>

			<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
				<div class="flex flex-wrap items-end gap-2.5">
					<select v-model="selectedDefId" class="h-8 rounded-lg border border-flixer-border bg-flixer-background px-3 text-xs text-flixer-text focus:border-flixer-accent focus:outline-none">
						<option v-for="def in definitions" :key="def.id" :value="def.id">{{ def.name }} ({{ def.type }})</option>
					</select>
					<input
						v-model="newIndexerBaseUrl"
						type="text"
						autocomplete="off"
						:placeholder="selectedDef?.defaultBaseUrl || 'Base URL'"
						class="h-8 min-w-[220px] rounded-lg border border-flixer-border bg-flixer-background px-3 text-xs text-flixer-text placeholder:text-flixer-muted focus:border-flixer-accent focus:outline-none"
					/>
					<template v-for="field in selectedDef?.requiredSettings ?? []" :key="field.key">
						<input
							v-model="newIndexerSettings[field.key]"
							:type="field.type === 'secret' ? 'password' : 'text'"
							autocomplete="new-password"
							:placeholder="field.label"
							class="h-8 rounded-lg border border-flixer-border bg-flixer-background px-3 text-xs text-flixer-text placeholder:text-flixer-muted focus:border-flixer-accent focus:outline-none"
						/>
					</template>
					<UiButton size="xs" variant="primary" @click="addIndexerModule">Activate Tracker</UiButton>
				</div>
			</div>

			<p v-if="indexers.length === 0" class="mt-4 rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4 py-6 text-center text-xs text-flixer-muted">
				No trackers configured yet. Select a module above to activate it.
			</p>
			<ul v-else class="mt-4 grid gap-3 md:grid-cols-2">
				<li v-for="idx in indexers" :key="idx.id" class="flex flex-col justify-between rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 transition hover:border-flixer-border">
					<div class="min-w-0">
						<div class="flex flex-wrap items-center gap-2">
							<h3 class="truncate text-sm font-semibold text-flixer-text">{{ idx.name }}</h3>
							<StatusPill :tone="statusTone(idx.healthStatus)">{{ idx.healthStatus }}</StatusPill>
							<StatusPill tone="neutral">{{ idx.protocol }}</StatusPill>
							<StatusPill v-if="idx.useFlaresolverr" tone="accent">FlareSolverr</StatusPill>
							<StatusPill v-if="idx.useProxy" tone="accent">VPN / Tailscale</StatusPill>
						</div>
						<p class="mt-1 truncate font-mono text-xs text-flixer-muted">{{ idx.baseUrl }}</p>
					</div>
					<div class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-flixer-border/50 pt-3">
						<div class="flex flex-wrap items-center gap-3">
							<label class="inline-flex cursor-pointer items-center gap-1.5 text-xs text-flixer-muted hover:text-flixer-text">
								<input
									type="checkbox"
									class="size-3.5 rounded border-flixer-border accent-flixer-primary"
									:checked="Boolean(idx.useFlaresolverr)"
									@change="toggleIndexerFlaresolverr(idx)"
								/>
								<span>Use FlareSolverr</span>
							</label>
							<label class="inline-flex cursor-pointer items-center gap-1.5 text-xs text-flixer-muted hover:text-flixer-text">
								<input
									type="checkbox"
									class="size-3.5 rounded border-flixer-border accent-flixer-primary"
									:checked="Boolean(idx.useProxy)"
									@change="toggleIndexerProxy(idx)"
								/>
								<span>Use VPN / Tailscale</span>
							</label>
						</div>
						<div class="flex flex-wrap gap-1.5">
							<UiButton size="xs" variant="secondary" @click="openIndexerModal(idx)">Edit</UiButton>
							<UiButton size="xs" variant="secondary" @click="testIndexer(idx.id)">Test</UiButton>
							<UiButton size="xs" variant="danger" @click="apiRequest({ method: 'DELETE', url: `/admin/fetcher/indexers/${idx.id}` }).then(loadAll)">Remove</UiButton>
						</div>
					</div>
				</li>
			</ul>
		</AdminSection>

		<template v-if="props.section === 'hunting'">
			<AdminSection
				title="Media Automation"
				description="Automated missing-media searches and quality upgrades with per-item cooldown protection."
				icon="lucide:crosshair"
				doc-id="fetcherAutomation"
			>
				<template #actions>
					<UiButton size="xs" variant="secondary" @click="openProfilesModal">Quality Profiles</UiButton>
					<UiButton size="xs" variant="primary" @click="runHunt('missing')">Search Missing Now</UiButton>
					<UiButton size="xs" variant="secondary" @click="runHunt('upgrade')">Check Upgrades Now</UiButton>
				</template>

				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					<div v-for="cfg in huntConfigs" :key="cfg.mediaType" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
						<div class="flex items-center justify-between gap-2">
							<p class="text-xs font-semibold uppercase tracking-wider text-flixer-text">{{ cfg.mediaType }}</p>
							<div class="flex items-center gap-1.5">
								<button type="button" class="text-[11px] text-flixer-muted hover:text-flixer-text" @click="startEditHunt(cfg)">Edit</button>
								<button type="button" @click="toggleHuntConfig(cfg)">
									<StatusPill :tone="cfg.enabled ? 'good' : 'neutral'">{{ cfg.enabled ? "Enabled" : "Paused" }}</StatusPill>
								</button>
							</div>
						</div>
						<template v-if="editingHunt && editingHunt.mediaType === cfg.mediaType">
							<form class="mt-2 space-y-2 text-xs" @submit.prevent="saveHuntConfig">
								<label class="flex items-center justify-between gap-2 text-flixer-muted">
									<span>Missing batch</span>
									<input v-model.number="editingHunt.missingBatchSize" type="number" min="1" max="100" class="h-7 w-16 rounded border border-flixer-border bg-flixer-background px-2 text-right font-mono text-flixer-text" />
								</label>
								<label class="flex items-center justify-between gap-2 text-flixer-muted">
									<span>Upgrade batch</span>
									<input v-model.number="editingHunt.upgradeBatchSize" type="number" min="1" max="100" class="h-7 w-16 rounded border border-flixer-border bg-flixer-background px-2 text-right font-mono text-flixer-text" />
								</label>
								<label class="flex items-center justify-between gap-2 text-flixer-muted">
									<span>Cooldown (h)</span>
									<input v-model.number="editingHunt.cooldownHours" type="number" min="1" max="720" class="h-7 w-16 rounded border border-flixer-border bg-flixer-background px-2 text-right font-mono text-flixer-text" />
								</label>
								<div class="flex justify-end gap-1 pt-1">
									<UiButton type="button" size="xs" variant="secondary" @click="editingHunt = null">Cancel</UiButton>
									<UiButton type="submit" size="xs" variant="primary">Save</UiButton>
								</div>
							</form>
						</template>
						<template v-else>
							<p class="mt-2 text-xs text-flixer-muted">Missing batch: <span class="font-mono text-flixer-text">{{ cfg.missingBatchSize }}</span></p>
							<p class="mt-1 text-xs text-flixer-muted">Upgrade batch: <span class="font-mono text-flixer-text">{{ cfg.upgradeBatchSize }}</span></p>
							<p class="mt-1 text-xs text-flixer-muted">Cooldown: <span class="font-mono text-flixer-text">{{ cfg.cooldownHours }}h</span></p>
						</template>
					</div>
				</div>
			</AdminSection>

			<AdminSection
				title="Missing & Wanted Media"
				description="Specific movies, episodes, tracks, and books that do not have a file yet for targeted search or mapping."
				icon="lucide:search-x"
				doc-id="fetcherMissingMedia"
			>
				<template #actions>
					<div class="inline-flex rounded-lg border border-flixer-border/70 bg-flixer-background/60 p-0.5 text-xs">
						<button
							v-for="f in [
								{ id: 'all', label: 'All' },
								{ id: 'movie', label: 'Movies' },
								{ id: 'episode', label: 'TV Shows' },
								{ id: 'track', label: 'Music' },
								{ id: 'book', label: 'Books' },
							]"
							:key="f.id"
							type="button"
							class="rounded px-2.5 py-1 font-semibold transition"
							:class="missingFilter === f.id ? 'bg-flixer-primary text-white' : 'text-flixer-muted hover:text-flixer-text'"
							@click="missingFilter = f.id as typeof missingFilter"
						>
							{{ f.label }}
						</button>
					</div>
					<UiButton variant="secondary" size="xs" :disabled="syncingLibraries" @click="syncLibraries">{{ syncingLibraries ? 'Syncing…' : 'Sync Libraries' }}</UiButton>
					<StatusPill tone="accent">{{ filteredMissingItems.length }}</StatusPill>
				</template>

				<p v-if="filteredMissingItems.length === 0" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4 py-6 text-center text-xs text-flixer-muted">
					No missing items in this category.
				</p>
				<ul v-else class="divide-y divide-flixer-border/50 overflow-hidden rounded-xl border border-flixer-border/70 bg-flixer-background/40">
					<li
						v-for="item in filteredMissingItems"
						:key="item.key"
						class="flex flex-col gap-3 px-4 py-3 transition hover:bg-white/[0.02] sm:flex-row sm:items-center sm:justify-between"
					>
						<div class="min-w-0 flex-1">
							<h3 class="truncate text-sm font-semibold text-flixer-text">
								{{ item.title }} <span v-if="item.year" class="text-flixer-muted">({{ item.year }})</span>
							</h3>
							<div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-flixer-muted">
								<StatusPill tone="neutral">{{ item.kind }}</StatusPill>
								<span class="truncate">{{ item.subtitle }}</span>
							</div>
						</div>
						<div class="flex shrink-0 flex-wrap items-center gap-1.5">
							<UiButton
								v-if="item.mediaType === 'series' || item.mediaType === 'music'"
								size="xs"
								variant="secondary"
								@click="openMediaDetail({ id: item.mediaId, mediaType: item.mediaType, title: item.title, year: item.year }, false)"
							>
								{{ item.mediaType === 'series' ? 'Episodes' : 'Tracks' }}
							</UiButton>
							<UiButton size="xs" variant="secondary" @click="openMissingPicker(item)">Pick Release</UiButton>
							<UiButton size="xs" variant="secondary" @click="openMissingMap(item)">Map File</UiButton>
							<UiButton size="xs" variant="primary" @click="searchMissingItem(item)">Search</UiButton>
						</div>
					</li>
				</ul>
			</AdminSection>

			<AdminSection
				title="Upcoming &amp; Release Calendar"
				description="Scheduled air dates and release dates for monitored episodes, albums, and books."
				icon="lucide:calendar"
				doc-id="fetcherCalendar"
			>
				<template #actions>
					<StatusPill tone="neutral">{{ calendarEntries.length }}</StatusPill>
				</template>
				<p v-if="calendarEntries.length === 0" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4 py-6 text-center text-xs text-flixer-muted">
					No dated releases found in tracked media.
				</p>
				<ul v-else class="divide-y divide-flixer-border/50 overflow-hidden rounded-xl border border-flixer-border/70 bg-flixer-background/40">
					<li v-for="entry in calendarEntries.slice(0, 20)" :key="entry.key" class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
						<div class="min-w-0 flex-1">
							<p class="truncate font-semibold text-flixer-text">{{ entry.title }}</p>
							<p class="mt-0.5 text-[11px] text-flixer-muted">{{ entry.subtitle }} · {{ entry.date }}</p>
						</div>
						<StatusPill :tone="entry.hasFile ? 'good' : 'neutral'">{{ entry.hasFile ? "Available" : "Missing" }}</StatusPill>
					</li>
				</ul>
			</AdminSection>
		</template>

		<AdminSection
			v-if="props.section === 'libraries'"
			title="Synced Flixer Libraries"
			description="Flixer Fetcher imports completed downloads into writable Flixer Libraries and honors read-only mounts."
			icon="lucide:folder-check"
			doc-id="fetcherSyncedLibraries"
		>
			<template #actions>
				<StatusPill tone="neutral">{{ flixerLibraries.length }}</StatusPill>
				<UiButton variant="secondary" size="xs" :disabled="syncingLibraries" @click="syncLibraries">{{ syncingLibraries ? 'Syncing…' : 'Sync Libraries' }}</UiButton>
				<router-link :to="{ name: 'admin', query: { tab: 'library' } }">
					<UiButton variant="secondary" size="xs">Manage in Libraries →</UiButton>
				</router-link>
			</template>

			<p v-if="flixerLibraries.some((l) => l.readOnly)" class="mb-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-3.5 py-2.5 text-xs leading-5 text-amber-200">
				Read-only libraries cannot receive downloaded media. Flixer Fetcher will only import into writable libraries.
			</p>

			<p v-if="flixerLibraries.length === 0" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4 py-6 text-center text-xs text-flixer-muted">
				No Flixer libraries configured yet.
			</p>
			<ul v-else class="grid gap-3 md:grid-cols-2">
				<li v-for="lib in flixerLibraries" :key="lib.id" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
					<div class="flex flex-wrap items-center gap-2">
						<h3 class="text-sm font-semibold text-flixer-text">{{ lib.name }}</h3>
						<StatusPill tone="neutral">{{ lib.type }}</StatusPill>
						<StatusPill :tone="lib.readOnly ? 'warn' : 'good'">{{ lib.readOnly ? "Read-Only" : "Writable" }}</StatusPill>
					</div>
					<p class="mt-1.5 font-mono text-xs text-flixer-muted">
						{{ lib.folders.map((f) => `${f.location}${f.readOnly ? " (read-only)" : ""}`).join(", ") || "No folders" }}
					</p>
				</li>
			</ul>
		</AdminSection>
	</div>
</template>
