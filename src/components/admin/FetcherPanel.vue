<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { apiRequest } from "../../api";
import { catchError } from "../../utils/catchError";
import { notify } from "../../composables/notify";
import AdminSection from "./AdminSection.vue";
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

const loading = ref(false);
const downloads = ref<DownloadRow[]>([]);
const media = ref<MediaRow[]>([]);
const indexers = ref<IndexerRow[]>([]);
const definitions = ref<TrackerDef[]>([]);
const huntConfigs = ref<HuntConfigRow[]>([]);
const flixerLibraries = ref<FlixerLibraryRow[]>([]);

const selectedDefId = ref("1337x");
const newIndexerBaseUrl = ref("");
const newIndexerSettings = ref<Record<string, string>>({});

const selectedDef = computed(() => definitions.value.find((d) => d.id === selectedDefId.value) ?? null);

function statusTone(status: string): "good" | "warn" | "bad" | "neutral" | "accent" {
	const s = status.toLowerCase();
	if (s === "healthy" || s === "completed" || s === "seeding") return "good";
	if (s === "downloading" || s === "queued" || s === "importing") return "accent";
	if (s === "degraded" || s === "paused" || s === "stalled") return "warn";
	if (s === "disabled" || s === "failed") return "bad";
	return "neutral";
}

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

async function searchMedia(id: string) {
	const [err] = await catchError(apiRequest({ method: "POST", url: `/admin/fetcher/media/${id}/search` }));
	if (err) return notify.error("Search failed.");
	notify.success("Search triggered.");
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
		<template v-if="props.section === 'queue'">
			<AdminSection
				title="Download Queue"
				description="Active BitTorrent and Usenet transfers managed by Flixer Fetcher."
				icon="lucide:download-cloud"
			>
				<template #actions>
					<StatusPill tone="accent">{{ downloads.length }}</StatusPill>
					<UiButton variant="secondary" size="xs" :disabled="loading" @click="loadAll">Refresh</UiButton>
				</template>

				<p v-if="downloads.length === 0" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4 py-6 text-center text-xs text-flixer-muted">
					No active or recent downloads.
				</p>
				<ul v-else class="grid gap-3 md:grid-cols-2">
					<li v-for="dl in downloads" :key="dl.id" class="flex flex-col justify-between rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 transition hover:border-flixer-border">
						<div class="min-w-0">
							<div class="flex flex-wrap items-center gap-2">
								<h3 class="truncate text-sm font-semibold text-flixer-text">{{ dl.title }}</h3>
								<StatusPill :tone="statusTone(dl.status)">{{ dl.status }}</StatusPill>
							</div>
							<p class="mt-1 font-mono text-xs text-flixer-muted">{{ dl.protocol }} · {{ dl.progress.toFixed(1) }}%</p>
						</div>
						<div class="mt-4 flex flex-wrap justify-end gap-1.5 border-t border-flixer-border/50 pt-3">
							<UiButton size="xs" variant="secondary" @click="apiRequest({ method: 'POST', url: `/admin/fetcher/downloads/${dl.id}/${dl.status === 'paused' ? 'resume' : 'pause'}` }).then(loadAll)">
								{{ dl.status === 'paused' ? 'Resume' : 'Pause' }}
							</UiButton>
							<UiButton size="xs" variant="danger" @click="apiRequest({ method: 'DELETE', url: `/admin/fetcher/downloads/${dl.id}` }).then(loadAll)">Remove</UiButton>
						</div>
					</li>
				</ul>
			</AdminSection>

			<AdminSection
				title="Monitored Media"
				description="Approved media requests currently tracked and searched by Flixer Fetcher."
				icon="lucide:list-video"
			>
				<template #actions>
					<StatusPill tone="neutral">{{ media.length }}</StatusPill>
					<router-link :to="{ name: 'admin', query: { tab: 'requests' } }">
						<UiButton variant="secondary" size="xs">Manage in Requests →</UiButton>
					</router-link>
				</template>

				<p v-if="media.length === 0" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4 py-6 text-center text-xs text-flixer-muted">
					No monitored media yet. Approved requests from Requests will appear here automatically.
				</p>
				<ul v-else class="grid gap-3 md:grid-cols-2">
					<li v-for="m in media" :key="m.id" class="flex flex-col justify-between rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 transition hover:border-flixer-border">
						<div class="min-w-0">
							<div class="flex flex-wrap items-center gap-2">
								<h3 class="truncate text-sm font-semibold text-flixer-text">
									{{ m.title }} <span v-if="m.year" class="text-flixer-muted">({{ m.year }})</span>
								</h3>
								<StatusPill :tone="m.hasFile ? 'good' : 'accent'">
									{{ m.hasFile ? (m.currentQuality ?? 'Available') : 'Wanted' }}
								</StatusPill>
							</div>
							<p class="mt-1 text-xs uppercase tracking-wider text-flixer-muted">{{ m.mediaType }}</p>
						</div>
						<div class="mt-4 flex flex-wrap justify-end gap-1.5 border-t border-flixer-border/50 pt-3">
							<UiButton size="xs" variant="secondary" @click="searchMedia(m.id)">Search</UiButton>
							<UiButton size="xs" variant="danger" @click="apiRequest({ method: 'DELETE', url: `/admin/fetcher/media/${m.id}` }).then(loadAll)">Remove</UiButton>
						</div>
					</li>
				</ul>
			</AdminSection>
		</template>

		<AdminSection
			v-if="props.section === 'indexers'"
			title="Modular Trackers & Indexers"
			description="Activate individual public or private tracker modules; each module only runs when configured."
			icon="lucide:radar"
		>
			<template #actions>
				<StatusPill tone="accent">{{ indexers.length }}</StatusPill>
				<UiButton variant="secondary" size="xs" :disabled="loading" @click="loadAll">Refresh</UiButton>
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
						</div>
						<p class="mt-1 truncate font-mono text-xs text-flixer-muted">{{ idx.baseUrl }}</p>
					</div>
					<div class="mt-4 flex flex-wrap justify-end gap-1.5 border-t border-flixer-border/50 pt-3">
						<UiButton size="xs" variant="secondary" @click="testIndexer(idx.id)">Test</UiButton>
						<UiButton size="xs" variant="danger" @click="apiRequest({ method: 'DELETE', url: `/admin/fetcher/indexers/${idx.id}` }).then(loadAll)">Remove</UiButton>
					</div>
				</li>
			</ul>
		</AdminSection>

		<AdminSection
			v-if="props.section === 'hunting'"
			title="Huntarr Automation"
			description="Automated missing-media and quality-upgrade hunting with per-item cooldown protection."
			icon="lucide:crosshair"
		>
			<template #actions>
				<UiButton size="xs" variant="primary" @click="runHunt('missing')">Hunt Missing Now</UiButton>
				<UiButton size="xs" variant="secondary" @click="runHunt('upgrade')">Hunt Upgrades Now</UiButton>
			</template>

			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				<div v-for="cfg in huntConfigs" :key="cfg.mediaType" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
					<div class="flex items-center justify-between gap-2">
						<p class="text-xs font-semibold uppercase tracking-wider text-flixer-text">{{ cfg.mediaType }}</p>
						<StatusPill :tone="cfg.enabled ? 'good' : 'neutral'">{{ cfg.enabled ? "Enabled" : "Disabled" }}</StatusPill>
					</div>
					<p class="mt-2 text-xs text-flixer-muted">Missing batch: <span class="font-mono text-flixer-text">{{ cfg.missingBatchSize }}</span></p>
					<p class="mt-1 text-xs text-flixer-muted">Upgrade batch: <span class="font-mono text-flixer-text">{{ cfg.upgradeBatchSize }}</span></p>
					<p class="mt-1 text-xs text-flixer-muted">Cooldown: <span class="font-mono text-flixer-text">{{ cfg.cooldownHours }}h</span></p>
				</div>
			</div>
		</AdminSection>

		<AdminSection
			v-if="props.section === 'libraries'"
			title="Synced Flixer Libraries"
			description="Flixer Fetcher imports completed downloads into writable Flixer Libraries and honors read-only mounts."
			icon="lucide:folder-check"
		>
			<template #actions>
				<StatusPill tone="neutral">{{ flixerLibraries.length }}</StatusPill>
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
