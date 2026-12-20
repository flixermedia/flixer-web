<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, openModal, useModalContext } from "@kolirt/vue-modal";
import { computed, onMounted, reactive, ref } from "vue";
import { apiRequest } from "../../api";
import { notify } from "../../composables/notify";
import { describeRequestError } from "../../composables/useProfile";
import { catchError } from "../../utils/catchError";
import TextInput from "../ui/TextInput.vue";
import UiButton from "../ui/UiButton.vue";
import UiSelect from "../ui/UiSelect.vue";
import { openAdminDocPopup } from "./adminHelp";
import AdminToggle from "./AdminToggle.vue";
import FetcherFolderPickerModal from "./FetcherFolderPickerModal.vue";

defineOptions({ modalGroup: "default" });

type MediaDomain = "movie" | "series" | "music" | "book";
type SettingsTab = "general" | MediaDomain;

interface NamingConfigRow {
	id: string;
	mediaType: MediaDomain;
	primaryFormat: string;
	seasonFolderFormat: string;
	episodeFormat: string;
	musicFormat: string;
	bookFormat: string;
	replaceIllegalChars: boolean;
}

const DEFAULTS: Record<MediaDomain, Omit<NamingConfigRow, "id" | "mediaType">> = {
	movie: {
		primaryFormat: "{Title} ({Year})/{Title} ({Year}) [{Quality}]",
		seasonFolderFormat: "Season {Season:00}",
		episodeFormat: "{SeriesTitle} - S{Season:00}E{Episode:00} - {EpisodeTitle} [{Quality}]",
		musicFormat: "{Artist}/{Album} ({Year})/{Track:00} - {Title}",
		bookFormat: "{Author}/{Title} ({Year})/{Title}",
		replaceIllegalChars: true,
	},
	series: {
		primaryFormat: "{Title} ({Year})",
		seasonFolderFormat: "Season {Season:00}",
		episodeFormat: "{SeriesTitle} - S{Season:00}E{Episode:00} - {EpisodeTitle} [{Quality}]",
		musicFormat: "{Artist}/{Album} ({Year})/{Track:00} - {Title}",
		bookFormat: "{Author}/{Title} ({Year})/{Title}",
		replaceIllegalChars: true,
	},
	music: {
		primaryFormat: "{Title} ({Year})",
		seasonFolderFormat: "Season {Season:00}",
		episodeFormat: "{SeriesTitle} - S{Season:00}E{Episode:00} - {EpisodeTitle} [{Quality}]",
		musicFormat: "{Artist}/{Album} ({Year})/{Track:00} - {Title}",
		bookFormat: "{Author}/{Title} ({Year})/{Title}",
		replaceIllegalChars: true,
	},
	book: {
		primaryFormat: "{Title} ({Year})",
		seasonFolderFormat: "Season {Season:00}",
		episodeFormat: "{SeriesTitle} - S{Season:00}E{Episode:00} - {EpisodeTitle} [{Quality}]",
		musicFormat: "{Artist}/{Album} ({Year})/{Track:00} - {Title}",
		bookFormat: "{Author}/{Title} ({Year})/{Title}",
		replaceIllegalChars: true,
	},
};

const { close, confirm } = useModalContext<boolean>();

const activeTab = ref<SettingsTab>("general");
const loading = ref(true);
const saving = ref(false);

const downloadDir = ref("");
const cleanupMinutes = ref("0");
const stallTimeoutMinutes = ref("15");
const stallRetryEnabled = ref(true);

const cleanupOptions = [
	{ value: "0", label: "Immediately after import" },
	{ value: "15", label: "15 minutes" },
	{ value: "60", label: "1 hour" },
	{ value: "360", label: "6 hours" },
	{ value: "1440", label: "24 hours" },
	{ value: "10080", label: "7 days" },
];

const stallOptions = [
	{ value: "0", label: "Never (keep stalled)" },
	{ value: "5", label: "5 minutes" },
	{ value: "15", label: "15 minutes" },
	{ value: "30", label: "30 minutes" },
	{ value: "60", label: "1 hour" },
	{ value: "180", label: "3 hours" },
];

const configs = reactive<Record<MediaDomain, Omit<NamingConfigRow, "id" | "mediaType">>>({
	movie: { ...DEFAULTS.movie },
	series: { ...DEFAULTS.series },
	music: { ...DEFAULTS.music },
	book: { ...DEFAULTS.book },
});

const tabs: Array<{ id: SettingsTab; label: string }> = [
	{ id: "general", label: "Queue & Storage" },
	{ id: "movie", label: "Movies" },
	{ id: "series", label: "TV Shows" },
	{ id: "music", label: "Music" },
	{ id: "book", label: "Books" },
];

const namingDomain = computed<MediaDomain>(() => (activeTab.value === "general" ? "movie" : activeTab.value));
const current = computed(() => configs[namingDomain.value]);

function previewTemplate(template: string, vars: Record<string, string | number>): string {
	let out = template
		.replace(/\{([A-Za-z0-9]+)(?::0(\d+))?\}/g, (_m, key: string, padStr?: string) => {
			const raw = vars[key];
			if (raw === undefined || raw === null) return "";
			if (padStr && typeof raw === "number") return String(raw).padStart(Number.parseInt(padStr, 10), "0");
			return String(raw);
		})
		.replace(/\(\s*\)/g, "")
		.replace(/\s{2,}/g, " ");
	if (current.value.replaceIllegalChars) {
		out = out
			.split("/")
			.map((seg) => seg.replace(/[<>:"/\\|?*\x00-\x1f]/g, "").replace(/\s+/g, " ").trim())
			.filter(Boolean)
			.join("/");
	}
	return out;
}

const previewPath = computed(() => {
	const cfg = current.value;
	if (activeTab.value === "movie") {
		return `${previewTemplate(cfg.primaryFormat, { Title: "The Matrix", Year: 1999, Quality: "Bluray-1080p" })}.mkv`;
	}
	if (activeTab.value === "series") {
		const show = previewTemplate(cfg.primaryFormat, { Title: "Breaking Bad", Year: 2008 });
		const season = previewTemplate(cfg.seasonFolderFormat, { Season: 1 });
		const ep = previewTemplate(cfg.episodeFormat, {
			SeriesTitle: "Breaking Bad",
			Season: 1,
			Episode: 1,
			EpisodeTitle: "Pilot",
			Quality: "WEBDL-1080p",
		});
		return `${show}/${season}/${ep}.mkv`;
	}
	if (activeTab.value === "music") {
		return `${previewTemplate(cfg.musicFormat, { Artist: "Fleetwood Mac", Album: "Rumours", Year: 1977, Track: 1, Title: "Second Hand News" })}.flac`;
	}
	return `${previewTemplate(cfg.bookFormat, { Author: "Bram Stoker", Title: "Dracula", Year: 1897 })}.epub`;
});

const tokenHints = computed(() => {
	if (activeTab.value === "movie") return ["{Title}", "{Year}", "{Quality}"];
	if (activeTab.value === "series") return ["{Title}", "{Year}", "{SeriesTitle}", "{Season:00}", "{Episode:00}", "{EpisodeTitle}", "{Quality}"];
	if (activeTab.value === "music") return ["{Artist}", "{Album}", "{Year}", "{Track:00}", "{Title}"];
	return ["{Author}", "{Title}", "{Year}"];
});

function resetTabDefaults() {
	if (activeTab.value === "general") return;
	Object.assign(configs[activeTab.value], DEFAULTS[activeTab.value]);
}

async function browseDownloadFolder() {
	const picked = await openModal<string>(FetcherFolderPickerModal, {
		props: { initialPath: downloadDir.value || undefined },
	}).catch(() => null);
	if (picked) downloadDir.value = picked;
}

async function loadNaming() {
	loading.value = true;
	const [namingRes, cleanupRes, stallRes, dirRes] = await Promise.all([
		catchError(apiRequest<NamingConfigRow[]>({ method: "GET", url: "/admin/fetcher/settings/naming" })),
		catchError(apiRequest<{ downloadCleanupMinutes: number }>({ method: "GET", url: "/admin/fetcher/settings/cleanup" })),
		catchError(apiRequest<{ stallTimeoutMinutes: number; stallRetryEnabled: boolean }>({ method: "GET", url: "/admin/fetcher/settings/stall" })),
		catchError(apiRequest<{ downloadDir: string }>({ method: "GET", url: "/admin/fetcher/settings/download-dir" })),
	]);
	loading.value = false;
	if (namingRes[0] || !namingRes[1]) {
		notify.error("Failed to load importer settings");
		return;
	}
	for (const row of namingRes[1].data) {
		if (row.mediaType in configs) {
			configs[row.mediaType] = {
				primaryFormat: row.primaryFormat,
				seasonFolderFormat: row.seasonFolderFormat,
				episodeFormat: row.episodeFormat,
				musicFormat: row.musicFormat,
				bookFormat: row.bookFormat,
				replaceIllegalChars: row.replaceIllegalChars,
			};
		}
	}
	if (!cleanupRes[0] && cleanupRes[1]) cleanupMinutes.value = String(cleanupRes[1].data.downloadCleanupMinutes ?? 0);
	if (!stallRes[0] && stallRes[1]) {
		stallTimeoutMinutes.value = String(stallRes[1].data.stallTimeoutMinutes ?? 15);
		stallRetryEnabled.value = stallRes[1].data.stallRetryEnabled ?? true;
	}
	if (!dirRes[0] && dirRes[1]) downloadDir.value = dirRes[1].data.downloadDir ?? "";
}

async function save() {
	saving.value = true;
	if (activeTab.value === "general") {
		const [cleanErr, stallErr] = await Promise.all([
			catchError(
				apiRequest({
					method: "PATCH",
					url: "/admin/fetcher/settings/cleanup",
					data: { downloadCleanupMinutes: Number(cleanupMinutes.value) || 0 },
				}),
			).then((r) => r[0]),
			catchError(
				apiRequest({
					method: "PATCH",
					url: "/admin/fetcher/settings/stall",
					data: {
						stallTimeoutMinutes: Number(stallTimeoutMinutes.value) || 0,
						stallRetryEnabled: stallRetryEnabled.value,
					},
				}),
			).then((r) => r[0]),
		]);
		saving.value = false;
		if (cleanErr || stallErr) {
			notify.error(describeRequestError(cleanErr || stallErr, "Failed to save queue settings"));
			return;
		}
		notify.success("Saved Queue & Storage settings");
		confirm(true);
		return;
	}
	const domain = activeTab.value;
	const [err] = await catchError(
		apiRequest({
			method: "PATCH",
			url: `/admin/fetcher/settings/naming/${domain}`,
			data: configs[domain],
		}),
	);
	saving.value = false;
	if (err) {
		notify.error(describeRequestError(err, "Failed to save importer naming settings"));
		return;
	}
	notify.success(`Saved ${tabs.find((t) => t.id === domain)?.label ?? domain} naming settings`);
	confirm(true);
}

onMounted(loadNaming);
</script>

<template>
	<ModalRoot class="flex items-center justify-center p-4">
		<ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col rounded border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
			<header class="flixer-modal-header flex items-start justify-between gap-3">
				<div>
					<ModalTitle class="shrink-0 text-lg font-semibold">Queue &amp; Importer Settings</ModalTitle>
					<ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">
						{{
							activeTab === "general"
								? "Configure download storage, post-import cleanup, and stalled transfer handling."
								: "Configure how Flixer Fetcher renames and organizes imported files inside each library."
						}}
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

			<div class="mt-4 flex w-full flex-wrap gap-1 rounded-lg border border-flixer-border/70 bg-flixer-background/60 p-1">
				<button
					v-for="tab in tabs"
					:key="tab.id"
					type="button"
					class="flex-1 rounded-md px-3 py-1.5 text-center text-xs font-semibold whitespace-nowrap transition"
					:class="activeTab === tab.id ? 'bg-flixer-primary text-white shadow-sm' : 'text-flixer-muted hover:bg-white/5 hover:text-flixer-text'"
					@click="activeTab = tab.id"
				>
					{{ tab.label }}
				</button>
			</div>

			<form class="flixer-modal-form mt-3" @submit.prevent="save">
				<div class="flixer-modal-form-body gap-4">
					<template v-if="activeTab === 'general'">
						<div class="flex items-center justify-between gap-3 rounded-lg border border-flixer-border/70 bg-flixer-background/40 px-4 py-3">
							<div class="flex min-w-0 items-center gap-3">
								<span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-flixer-primary/15 text-flixer-accent">
									<Icon icon="lucide:folder" class="size-4" aria-hidden="true" />
								</span>
								<div class="min-w-0">
									<p class="text-xs font-semibold text-flixer-text">In-Progress Download Folder</p>
									<p class="mt-0.5 truncate font-mono text-xs text-flixer-muted">{{ downloadDir || "Default Download Folder" }}</p>
								</div>
							</div>
							<UiButton type="button" size="xs" variant="secondary" @click="browseDownloadFolder">Browse…</UiButton>
						</div>

						<div class="grid gap-4 sm:grid-cols-2">
							<div class="block text-xs font-medium text-flixer-muted">
								<span>Dispose Files After Import</span>
								<UiSelect v-model="cleanupMinutes" class="mt-1.5" :options="cleanupOptions" />
							</div>
							<div class="block text-xs font-medium text-flixer-muted">
								<span>Stalled Download Timeout</span>
								<UiSelect v-model="stallTimeoutMinutes" class="mt-1.5" :options="stallOptions" />
							</div>
						</div>

						<div class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 px-4 py-2">
							<AdminToggle
								v-model="stallRetryEnabled"
								label="Auto-retry next release when stalled"
								description="Blocklist stalled releases and search trackers for the next best match."
							/>
						</div>
					</template>

					<template v-else-if="activeTab === 'movie'">
						<TextInput
							v-model="configs.movie.primaryFormat"
							label="Movie Path & Filename Format"
							name="moviePrimaryFormat"
							placeholder="{Title} ({Year})/{Title} ({Year}) [{Quality}]"
							autocomplete="off"
						/>
					</template>

					<template v-else-if="activeTab === 'series'">
						<div class="grid gap-4 sm:grid-cols-2">
							<TextInput
								v-model="configs.series.primaryFormat"
								label="Series Folder Format"
								name="seriesFolderFormat"
								placeholder="{Title} ({Year})"
								autocomplete="off"
							/>
							<TextInput
								v-model="configs.series.seasonFolderFormat"
								label="Season Folder Format"
								name="seasonFolderFormat"
								placeholder="Season {Season:00}"
								autocomplete="off"
							/>
						</div>
						<TextInput
							v-model="configs.series.episodeFormat"
							label="Episode Filename Format"
							name="episodeFormat"
							placeholder="{SeriesTitle} - S{Season:00}E{Episode:00} - {EpisodeTitle} [{Quality}]"
							autocomplete="off"
						/>
					</template>

					<template v-else-if="activeTab === 'music'">
						<TextInput
							v-model="configs.music.musicFormat"
							label="Music Path & Track Format"
							name="musicFormat"
							placeholder="{Artist}/{Album} ({Year})/{Track:00} - {Title}"
							autocomplete="off"
						/>
					</template>

					<template v-else>
						<TextInput
							v-model="configs.book.bookFormat"
							label="Book / Audiobook Path & Filename Format"
							name="bookFormat"
							placeholder="{Author}/{Title} ({Year})/{Title}"
							autocomplete="off"
						/>
					</template>

					<template v-if="activeTab !== 'general'">
						<div class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-3.5">
							<p class="text-[11px] font-semibold uppercase tracking-wider text-flixer-muted">Live Preview</p>
							<p class="mt-1 break-all font-mono text-xs text-flixer-accent">{{ previewPath }}</p>
							<div class="mt-2.5 flex flex-wrap gap-1.5">
								<span
									v-for="tok in tokenHints"
									:key="tok"
									class="rounded border border-flixer-border/50 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-flixer-muted"
								>
									{{ tok }}
								</span>
							</div>
						</div>

						<div class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 px-4 py-1.5">
							<AdminToggle v-model="configs[namingDomain].replaceIllegalChars" label="Replace Illegal Filename Characters" />
						</div>
					</template>
				</div>

				<div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<UiButton v-if="activeTab !== 'general'" type="button" variant="outline" size="sm" :disabled="saving || loading" @click="resetTabDefaults">
							Reset Defaults
						</UiButton>
					</div>
					<div class="flex flex-col-reverse gap-3 sm:flex-row">
						<UiButton type="button" variant="outline" :disabled="saving" @click="close()">Cancel</UiButton>
						<UiButton type="submit" variant="primary" :disabled="saving || loading">
							{{ saving ? "Saving…" : "Save Changes" }}
						</UiButton>
					</div>
				</div>
			</form>
		</ModalContent>
	</ModalRoot>
</template>
