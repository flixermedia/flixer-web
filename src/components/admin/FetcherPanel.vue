<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { apiRequest } from "../../api";
import { catchError } from "../../utils/catchError";
import { notify } from "../../composables/notify";
import UiButton from "../ui/UiButton.vue";

type SubTab = "queue" | "media" | "indexers" | "hunting" | "settings";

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
	protocol: string;
	baseUrl: string;
	definitionId?: string | null;
	enabled: boolean;
	healthStatus: string;
}

interface DownloadRow {
	id: string;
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
}

interface HuntConfigRow {
	mediaType: string;
	enabled: boolean;
	missingBatchSize: number;
	upgradeBatchSize: number;
	cooldownHours: number;
}

interface FlixerLibraryRow {
	id: string;
	name: string;
	type: string;
	readOnly: boolean;
	writable: boolean;
	folders: Array<{ location: string; available: boolean; writable: boolean; readOnly: boolean }>;
}

const activeTab = ref<SubTab>("queue");
const loading = ref(false);
const downloads = ref<DownloadRow[]>([]);
const media = ref<MediaRow[]>([]);
const indexers = ref<IndexerRow[]>([]);
const definitions = ref<TrackerDef[]>([]);
const huntConfigs = ref<HuntConfigRow[]>([]);
const flixerLibraries = ref<FlixerLibraryRow[]>([]);

const newMediaType = ref<"movie" | "series" | "music" | "book">("movie");
const newMediaTitle = ref("");
const newMediaYear = ref<string>("");
const newMediaLibraryId = ref<string>("");

const selectedDefId = ref("1337x");
const newIndexerBaseUrl = ref("");
const newIndexerSettings = ref<Record<string, string>>({});

const selectedDef = computed(() => definitions.value.find((d) => d.id === selectedDefId.value) ?? null);

async function loadAll() {
	loading.value = true;
	const [dl, med, idx, defs, hunt, libs] = await Promise.all([
		catchError(apiRequest<DownloadRow[]>({ method: "GET", url: "/admin/fetcher/downloads" })),
		catchError(apiRequest<MediaRow[]>({ method: "GET", url: "/admin/fetcher/media" })),
		catchError(apiRequest<IndexerRow[]>({ method: "GET", url: "/admin/fetcher/indexers" })),
		catchError(apiRequest<TrackerDef[]>({ method: "GET", url: "/admin/fetcher/indexers/definitions" })),
		catchError(apiRequest<HuntConfigRow[]>({ method: "GET", url: "/admin/fetcher/hunting/configs" })),
		catchError(apiRequest<FlixerLibraryRow[]>({ method: "GET", url: "/admin/fetcher/libraries" })),
	]);
	if (!dl[0] && dl[1]) downloads.value = dl[1].data;
	if (!med[0] && med[1]) media.value = med[1].data;
	if (!idx[0] && idx[1]) indexers.value = idx[1].data;
	if (!defs[0] && defs[1]) definitions.value = defs[1].data;
	if (!hunt[0] && hunt[1]) huntConfigs.value = hunt[1].data;
	if (!libs[0] && libs[1]) flixerLibraries.value = libs[1].data;
	loading.value = false;
}

async function addMedia() {
	if (!newMediaTitle.value.trim()) return;
	const [err] = await catchError(
		apiRequest({
			method: "POST",
			url: "/admin/fetcher/media",
			data: {
				mediaType: newMediaType.value,
				title: newMediaTitle.value.trim(),
				year: newMediaYear.value ? Number.parseInt(newMediaYear.value, 10) : null,
				libraryId: newMediaLibraryId.value || null,
			},
		}),
	);
	if (err) return notify.error("Failed to add monitored item.");
	newMediaTitle.value = "";
	newMediaYear.value = "";
	await loadAll();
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
	notify.success(`${def.name} enabled.`);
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

async function runHunt(mode: "missing" | "upgrade") {
	const [err] = await catchError(apiRequest({ method: "POST", url: "/admin/fetcher/hunting/run", data: { mode } }));
	if (err) return notify.error("Hunt cycle failed.");
	notify.success(`Triggered ${mode} hunt cycle.`);
	await loadAll();
}

onMounted(() => {
	void loadAll();
});
</script>

<template>
	<div class="flex flex-col gap-6">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="flex flex-wrap gap-2">
				<UiButton v-for="t in (['queue', 'media', 'indexers', 'hunting', 'settings'] as const)" :key="t"
					:variant="activeTab === t ? 'primary' : 'secondary'" size="sm" @click="activeTab = t">
					{{ t.charAt(0).toUpperCase() + t.slice(1) }}
				</UiButton>
			</div>
			<UiButton variant="secondary" size="sm" :disabled="loading" @click="loadAll">Refresh</UiButton>
		</div>

		<section v-if="activeTab === 'queue'" class="rounded-xl border border-flixer-border bg-flixer-surface/60 p-4">
			<h3 class="text-sm font-semibold text-white">Download Queue</h3>
			<p v-if="downloads.length === 0" class="mt-3 text-xs text-flixer-muted">No active or recent downloads.</p>
			<div v-else class="mt-3 flex flex-col gap-2">
				<div v-for="dl in downloads" :key="dl.id" class="flex items-center justify-between rounded-lg border border-flixer-border/60 bg-black/20 px-3 py-2 text-xs">
					<div>
						<div class="font-medium text-white">{{ dl.title }}</div>
						<div class="text-flixer-muted">{{ dl.protocol }} · {{ dl.status }} · {{ dl.progress.toFixed(1) }}%</div>
					</div>
					<div class="flex gap-2">
						<UiButton size="sm" variant="secondary" @click="apiRequest({ method: 'POST', url: `/admin/fetcher/downloads/${dl.id}/${dl.status === 'paused' ? 'resume' : 'pause'}` }).then(loadAll)">
							{{ dl.status === 'paused' ? 'Resume' : 'Pause' }}
						</UiButton>
						<UiButton size="sm" variant="secondary" @click="apiRequest({ method: 'DELETE', url: `/admin/fetcher/downloads/${dl.id}` }).then(loadAll)">Remove</UiButton>
					</div>
				</div>
			</div>
		</section>

		<section v-if="activeTab === 'media'" class="rounded-xl border border-flixer-border bg-flixer-surface/60 p-4">
			<h3 class="text-sm font-semibold text-white">Monitored Media</h3>
			<div class="mt-3 flex flex-wrap gap-2">
				<select v-model="newMediaType" class="rounded border border-flixer-border bg-flixer-background px-2.5 py-1.5 text-xs text-white">
					<option value="movie">Movie</option>
					<option value="series">TV Series</option>
					<option value="music">Music Artist</option>
					<option value="book">Book / Audiobook</option>
				</select>
				<input v-model="newMediaTitle" type="text" placeholder="Title or Artist/Author" class="min-w-[220px] rounded border border-flixer-border bg-flixer-background px-2.5 py-1.5 text-xs text-white" />
				<input v-model="newMediaYear" type="text" placeholder="Year" class="w-24 rounded border border-flixer-border bg-flixer-background px-2.5 py-1.5 text-xs text-white" />
				<select v-model="newMediaLibraryId" class="rounded border border-flixer-border bg-flixer-background px-2.5 py-1.5 text-xs text-white">
					<option value="">Auto-match Writable Flixer Library</option>
					<option v-for="lib in flixerLibraries" :key="lib.id" :value="lib.id" :disabled="lib.readOnly">
						{{ lib.name }} ({{ lib.type }}){{ lib.readOnly ? " — Read-Only" : "" }}
					</option>
				</select>
				<UiButton size="sm" @click="addMedia">Add Monitored</UiButton>
			</div>
			<div class="mt-4 flex flex-col gap-2">
				<div v-for="m in media" :key="m.id" class="flex items-center justify-between rounded-lg border border-flixer-border/60 bg-black/20 px-3 py-2 text-xs">
					<div>
						<div class="font-medium text-white">{{ m.title }} <span v-if="m.year" class="text-flixer-muted">({{ m.year }})</span></div>
						<div class="text-flixer-muted">{{ m.mediaType }} · {{ m.hasFile ? `Available (${m.currentQuality ?? 'OK'})` : 'Wanted' }}</div>
					</div>
					<UiButton size="sm" variant="secondary" @click="apiRequest({ method: 'DELETE', url: `/admin/fetcher/media/${m.id}` }).then(loadAll)">Remove</UiButton>
				</div>
			</div>
		</section>

		<section v-if="activeTab === 'indexers'" class="rounded-xl border border-flixer-border bg-flixer-surface/60 p-4">
			<h3 class="text-sm font-semibold text-white">Modular Trackers &amp; Indexers</h3>
			<div class="mt-3 flex flex-wrap items-end gap-2">
				<select v-model="selectedDefId" class="rounded border border-flixer-border bg-flixer-background px-2.5 py-1.5 text-xs text-white">
					<option v-for="def in definitions" :key="def.id" :value="def.id">{{ def.name }} ({{ def.type }})</option>
				</select>
				<input v-model="newIndexerBaseUrl" type="text" :placeholder="selectedDef?.defaultBaseUrl || 'Base URL'" class="min-w-[220px] rounded border border-flixer-border bg-flixer-background px-2.5 py-1.5 text-xs text-white" />
				<template v-for="field in selectedDef?.requiredSettings ?? []" :key="field.key">
					<input v-model="newIndexerSettings[field.key]" :type="field.type === 'secret' ? 'password' : 'text'" :placeholder="field.label" class="rounded border border-flixer-border bg-flixer-background px-2.5 py-1.5 text-xs text-white" />
				</template>
				<UiButton size="sm" @click="addIndexerModule">Activate Tracker</UiButton>
			</div>
			<div class="mt-4 flex flex-col gap-2">
				<div v-for="idx in indexers" :key="idx.id" class="flex items-center justify-between rounded-lg border border-flixer-border/60 bg-black/20 px-3 py-2 text-xs">
					<div>
						<div class="font-medium text-white">{{ idx.name }}</div>
						<div class="text-flixer-muted">{{ idx.protocol }} · {{ idx.healthStatus }} · {{ idx.baseUrl }}</div>
					</div>
					<div class="flex gap-2">
						<UiButton size="sm" variant="secondary" @click="testIndexer(idx.id)">Test</UiButton>
						<UiButton size="sm" variant="secondary" @click="apiRequest({ method: 'DELETE', url: `/admin/fetcher/indexers/${idx.id}` }).then(loadAll)">Remove</UiButton>
					</div>
				</div>
			</div>
		</section>

		<section v-if="activeTab === 'hunting'" class="rounded-xl border border-flixer-border bg-flixer-surface/60 p-4">
			<div class="flex items-center justify-between">
				<h3 class="text-sm font-semibold text-white">Huntarr Automation</h3>
				<div class="flex gap-2">
					<UiButton size="sm" @click="runHunt('missing')">Hunt Missing Now</UiButton>
					<UiButton size="sm" variant="secondary" @click="runHunt('upgrade')">Hunt Upgrades Now</UiButton>
				</div>
			</div>
			<div class="mt-4 grid gap-2 sm:grid-cols-2">
				<div v-for="cfg in huntConfigs" :key="cfg.mediaType" class="rounded-lg border border-flixer-border/60 bg-black/20 p-3 text-xs">
					<div class="font-semibold uppercase text-white">{{ cfg.mediaType }}</div>
					<div class="mt-1 text-flixer-muted">Missing batch: {{ cfg.missingBatchSize }} · Upgrade batch: {{ cfg.upgradeBatchSize }} · Cooldown: {{ cfg.cooldownHours }}h</div>
				</div>
			</div>
		</section>

		<section v-if="activeTab === 'settings'" class="rounded-xl border border-flixer-border bg-flixer-surface/60 p-4">
			<div class="flex items-center justify-between">
				<h3 class="text-sm font-semibold text-white">Synced Flixer Libraries</h3>
				<router-link :to="{ name: 'admin', query: { tab: 'library' } }" class="text-xs font-semibold text-flixer-accent hover:underline">Manage in Libraries</router-link>
			</div>
			<p v-if="flixerLibraries.length === 0" class="mt-3 text-xs text-flixer-muted">No Flixer libraries configured yet.</p>
			<div v-else class="mt-4 flex flex-col gap-2">
				<p v-if="flixerLibraries.some((l) => l.readOnly)" class="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
					Read-only libraries cannot receive downloaded media. Flixer Fetcher will only import into writable libraries.
				</p>
				<div v-for="lib in flixerLibraries" :key="lib.id" class="flex items-center justify-between rounded-lg border border-flixer-border/60 bg-black/20 px-3 py-2 text-xs">
					<div>
						<span class="font-semibold text-white">{{ lib.name }}</span>
						<span class="ml-2 uppercase text-flixer-accent">{{ lib.type }}</span>
						<span
							class="ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase"
							:class="lib.readOnly ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'"
						>
							{{ lib.readOnly ? "Read-Only" : "Writable" }}
						</span>
						<div class="mt-0.5 text-flixer-muted">{{ lib.folders.map((f) => `${f.location}${f.readOnly ? " (read-only)" : ""}`).join(", ") || "No folders" }}</div>
					</div>
				</div>
			</div>
		</section>
	</div>
</template>
