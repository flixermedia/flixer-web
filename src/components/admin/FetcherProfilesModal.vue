<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from "@kolirt/vue-modal";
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
import StatusPill from "./StatusPill.vue";

defineOptions({ modalGroup: "default" });

type MediaDomain = "movie" | "series" | "music" | "book";

interface QualityProfileRow {
	id: string;
	name: string;
	mediaType: MediaDomain;
	cutoffQuality: string;
	upgradeAllowed: boolean;
	items: Array<{ quality: string; allowed: boolean }>;
}

interface CustomFormatRow {
	id: string;
	name: string;
	mediaType: MediaDomain;
	includeWhenRenaming: boolean;
	specifications: Array<{ name: string; implementation: string; negate: boolean; required: boolean; fields: Record<string, unknown> }>;
}

interface ReleaseProfileRow {
	id: string;
	name: string;
	mediaType: MediaDomain;
	enabled: boolean;
	requiredTerms: string[];
	ignoredTerms: string[];
	minSizeMb: number | null;
	maxSizeMb: number | null;
}

const DOMAIN_QUALITIES: Record<MediaDomain, string[]> = {
	movie: ["Bluray-2160p", "WEBDL-2160p", "Bluray-1080p", "WEBDL-1080p", "HDTV-1080p", "Bluray-720p", "WEBDL-720p", "SDTV"],
	series: ["Bluray-2160p", "WEBDL-2160p", "Bluray-1080p", "WEBDL-1080p", "HDTV-1080p", "Bluray-720p", "WEBDL-720p", "HDTV-720p", "SDTV"],
	music: ["FLAC", "ALAC", "MP3-320", "MP3-V0", "AAC-256"],
	book: ["EPUB", "MOBI", "PDF", "M4B", "MP3-320"],
};

const { close } = useModalContext<boolean>();

const activeTab = ref<"profiles" | "formats" | "release">("profiles");
const loading = ref(true);
const saving = ref(false);
const profiles = ref<QualityProfileRow[]>([]);
const customFormats = ref<CustomFormatRow[]>([]);
const releaseProfiles = ref<ReleaseProfileRow[]>([]);

const releaseForm = reactive({
	name: "",
	mediaType: "movie" as MediaDomain,
	requiredTermsText: "",
	ignoredTermsText: "",
	minSizeMb: "" as string | number,
	maxSizeMb: "" as string | number,
});

const editingProfileId = ref<string | null>(null);
const profileForm = reactive({
	name: "",
	mediaType: "movie" as MediaDomain,
	cutoffQuality: "Bluray-1080p",
	upgradeAllowed: true,
	allowedQualities: new Set<string>(["Bluray-1080p", "WEBDL-1080p"]),
});

const trashMediaType = ref<MediaDomain>("movie");
const trashJson = ref("");

const availableQualities = computed(() => DOMAIN_QUALITIES[profileForm.mediaType]);

function resetProfileForm(domain: MediaDomain = "movie") {
	editingProfileId.value = null;
	profileForm.name = "";
	profileForm.mediaType = domain;
	const list = DOMAIN_QUALITIES[domain];
	profileForm.cutoffQuality = list[2] ?? list[0];
	profileForm.upgradeAllowed = true;
	profileForm.allowedQualities = new Set(list.slice(0, 4));
}

function editProfile(p: QualityProfileRow) {
	editingProfileId.value = p.id;
	profileForm.name = p.name;
	profileForm.mediaType = p.mediaType;
	profileForm.cutoffQuality = p.cutoffQuality;
	profileForm.upgradeAllowed = p.upgradeAllowed;
	profileForm.allowedQualities = new Set((p.items ?? []).filter((i) => i.allowed).map((i) => i.quality));
}

function toggleQuality(q: string) {
	const next = new Set(profileForm.allowedQualities);
	if (next.has(q)) next.delete(q);
	else next.add(q);
	profileForm.allowedQualities = next;
}

async function loadData() {
	loading.value = true;
	const [pRes, cfRes, rpRes] = await Promise.all([
		catchError(apiRequest<QualityProfileRow[]>({ method: "GET", url: "/admin/fetcher/profiles" })),
		catchError(apiRequest<CustomFormatRow[]>({ method: "GET", url: "/admin/fetcher/profiles/custom-formats" })),
		catchError(apiRequest<ReleaseProfileRow[]>({ method: "GET", url: "/admin/fetcher/profiles/release-profiles" })),
	]);
	loading.value = false;
	profiles.value = pRes[1]?.data ?? [];
	customFormats.value = cfRes[1]?.data ?? [];
	releaseProfiles.value = rpRes[1]?.data ?? [];
}

async function saveReleaseProfile() {
	if (!releaseForm.name.trim()) {
		notify.error("Enter a release profile name.");
		return;
	}
	saving.value = true;
	const parseList = (raw: string) =>
		raw
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
	const [err] = await catchError(
		apiRequest({
			method: "POST",
			url: "/admin/fetcher/profiles/release-profiles",
			data: {
				name: releaseForm.name.trim(),
				mediaType: releaseForm.mediaType,
				enabled: true,
				requiredTerms: parseList(releaseForm.requiredTermsText),
				ignoredTerms: parseList(releaseForm.ignoredTermsText),
				minSizeMb: releaseForm.minSizeMb ? Number(releaseForm.minSizeMb) : null,
				maxSizeMb: releaseForm.maxSizeMb ? Number(releaseForm.maxSizeMb) : null,
			},
		}),
	);
	saving.value = false;
	if (err) {
		notify.error(describeRequestError(err, "Failed to save release profile."));
		return;
	}
	notify.success("Release profile saved.");
	releaseForm.name = "";
	releaseForm.requiredTermsText = "";
	releaseForm.ignoredTermsText = "";
	releaseForm.minSizeMb = "";
	releaseForm.maxSizeMb = "";
	await loadData();
}

async function deleteReleaseProfile(id: string) {
	const [err] = await catchError(apiRequest({ method: "DELETE", url: `/admin/fetcher/profiles/release-profiles/${id}` }));
	if (err) {
		notify.error(describeRequestError(err, "Failed to delete release profile."));
		return;
	}
	notify.success("Release profile deleted.");
	await loadData();
}

async function saveProfile() {
	if (!profileForm.name.trim()) {
		notify.error("Enter a profile name.");
		return;
	}
	saving.value = true;
	const items = DOMAIN_QUALITIES[profileForm.mediaType].map((q) => ({
		quality: q,
		allowed: profileForm.allowedQualities.has(q),
	}));
	const payload = {
		name: profileForm.name.trim(),
		mediaType: profileForm.mediaType,
		cutoffQuality: profileForm.cutoffQuality,
		upgradeAllowed: profileForm.upgradeAllowed,
		items,
	};
	const [err] = await catchError(
		editingProfileId.value
			? apiRequest({ method: "PATCH", url: `/admin/fetcher/profiles/${editingProfileId.value}`, data: payload })
			: apiRequest({ method: "POST", url: "/admin/fetcher/profiles", data: payload }),
	);
	saving.value = false;
	if (err) {
		notify.error(describeRequestError(err, "Failed to save quality profile."));
		return;
	}
	notify.success("Quality profile saved.");
	resetProfileForm(profileForm.mediaType);
	await loadData();
}

async function deleteProfile(id: string) {
	const [err] = await catchError(apiRequest({ method: "DELETE", url: `/admin/fetcher/profiles/${id}` }));
	if (err) {
		notify.error(describeRequestError(err, "Failed to delete profile."));
		return;
	}
	notify.success("Quality profile deleted.");
	await loadData();
}

async function importTrashFormat() {
	if (!trashJson.value.trim()) return;
	let parsed: Record<string, unknown>;
	try {
		parsed = JSON.parse(trashJson.value);
	} catch {
		notify.error("Invalid JSON format.");
		return;
	}
	saving.value = true;
	const [err] = await catchError(
		apiRequest({
			method: "POST",
			url: "/admin/fetcher/profiles/custom-formats/import-trash",
			data: {
				mediaType: trashMediaType.value,
				name: String(parsed.name || "Imported Custom Format"),
				includeCustomFormatWhenRenaming: Boolean(parsed.includeCustomFormatWhenRenaming),
				specifications: Array.isArray(parsed.specifications) ? parsed.specifications : [],
			},
		}),
	);
	saving.value = false;
	if (err) {
		notify.error(describeRequestError(err, "Failed to import TRaSH Custom Format."));
		return;
	}
	notify.success("Custom Format imported.");
	trashJson.value = "";
	await loadData();
}

async function deleteCustomFormat(id: string) {
	const [err] = await catchError(apiRequest({ method: "DELETE", url: `/admin/fetcher/profiles/custom-formats/${id}` }));
	if (err) {
		notify.error(describeRequestError(err, "Failed to delete Custom Format."));
		return;
	}
	notify.success("Custom Format deleted.");
	await loadData();
}

onMounted(loadData);
</script>

<template>
	<ModalRoot class="flex items-center justify-center p-4">
		<ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col rounded border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
			<header class="flixer-modal-header flex items-start justify-between gap-3">
				<div>
					<ModalTitle class="shrink-0 text-lg font-semibold">Quality Profiles &amp; Custom Formats</ModalTitle>
					<ModalDescription class="mt-1 shrink-0 text-sm text-flixer-muted">
						Manage quality cutoffs, upgrade rules, and TRaSH Guides custom format scoring.
					</ModalDescription>
				</div>
				<a
					href="/admin/docs/fetcherHunting"
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border border-flixer-border/40 bg-flixer-surface/60 text-flixer-muted transition hover:border-flixer-accent/40 hover:bg-flixer-primary/15 hover:text-flixer-accent"
					title="Open Media Automation documentation"
					aria-label="Open Media Automation documentation"
					@click.prevent="openAdminDocPopup('fetcherHunting')"
				>
					<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5m0 4h.01" /></svg>
				</a>
			</header>

			<div class="mt-4 flex w-full gap-1 rounded-lg border border-flixer-border/70 bg-flixer-background/60 p-1">
				<button
					type="button"
					class="flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition"
					:class="activeTab === 'profiles' ? 'bg-flixer-primary text-white shadow-sm' : 'text-flixer-muted hover:bg-white/5 hover:text-flixer-text'"
					@click="activeTab = 'profiles'"
				>
					Quality Profiles ({{ profiles.length }})
				</button>
				<button
					type="button"
					class="flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition"
					:class="activeTab === 'formats' ? 'bg-flixer-primary text-white shadow-sm' : 'text-flixer-muted hover:bg-white/5 hover:text-flixer-text'"
					@click="activeTab = 'formats'"
				>
					Custom Formats ({{ customFormats.length }})
				</button>
				<button
					type="button"
					class="flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition"
					:class="activeTab === 'release' ? 'bg-flixer-primary text-white shadow-sm' : 'text-flixer-muted hover:bg-white/5 hover:text-flixer-text'"
					@click="activeTab = 'release'"
				>
					Release Profiles ({{ releaseProfiles.length }})
				</button>
			</div>

			<div class="mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
				<p v-if="loading" class="py-8 text-center text-xs text-flixer-muted">Loading...</p>

				<template v-else-if="activeTab === 'profiles'">
					<ul class="divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/70 bg-flixer-background/40">
						<li v-for="p in profiles" :key="p.id" class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
							<div class="min-w-0">
								<div class="flex items-center gap-2">
									<span class="font-semibold text-flixer-text">{{ p.name }}</span>
									<StatusPill tone="neutral">{{ p.mediaType }}</StatusPill>
									<StatusPill tone="accent">Cutoff: {{ p.cutoffQuality }}</StatusPill>
									<StatusPill :tone="p.upgradeAllowed ? 'good' : 'neutral'">{{ p.upgradeAllowed ? "Upgrades On" : "No Upgrades" }}</StatusPill>
								</div>
							</div>
							<div class="flex items-center gap-1.5">
								<UiButton size="xs" variant="secondary" @click="editProfile(p)">Edit</UiButton>
								<UiButton size="xs" variant="danger" @click="deleteProfile(p.id)">Delete</UiButton>
							</div>
						</li>
					</ul>

					<form class="space-y-3 rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-4" @submit.prevent="saveProfile">
						<div class="flex items-center justify-between">
							<p class="text-xs font-semibold text-flixer-text">{{ editingProfileId ? "Edit Quality Profile" : "New Quality Profile" }}</p>
							<UiButton v-if="editingProfileId" type="button" size="xs" variant="secondary" @click="resetProfileForm()">Cancel Edit</UiButton>
						</div>
						<div class="grid gap-3 sm:grid-cols-3">
							<TextInput v-model="profileForm.name" label="Profile Name" placeholder="HD - 1080p" />
							<label class="block text-xs font-medium text-flixer-muted">
								<span>Media Type</span>
								<UiSelect
									v-model="profileForm.mediaType"
									:options="[
										{ value: 'movie', label: 'Movies' },
										{ value: 'series', label: 'TV Shows' },
										{ value: 'music', label: 'Music' },
										{ value: 'book', label: 'Books' },
									]"
									class="mt-1.5"
									@update:model-value="(v) => { if (!editingProfileId) resetProfileForm(v as MediaDomain); }"
								/>
							</label>
							<label class="block text-xs font-medium text-flixer-muted">
								<span>Cutoff Quality</span>
								<UiSelect
									v-model="profileForm.cutoffQuality"
									:options="availableQualities.map((q) => ({ value: q, label: q }))"
									class="mt-1.5"
								/>
							</label>
						</div>
						<div>
							<p class="mb-1.5 text-xs font-medium text-flixer-muted">Allowed Qualities</p>
							<div class="flex flex-wrap gap-2">
								<button
									v-for="q in availableQualities"
									:key="q"
									type="button"
									class="rounded border px-2.5 py-1 text-xs transition"
									:class="profileForm.allowedQualities.has(q) ? 'border-flixer-accent bg-flixer-primary/20 text-flixer-text' : 'border-flixer-border bg-flixer-background/60 text-flixer-muted'"
									@click="toggleQuality(q)"
								>
									{{ q }}
								</button>
							</div>
						</div>
						<div class="flex flex-wrap items-center justify-between gap-3 pt-1">
							<AdminToggle v-model="profileForm.upgradeAllowed" label="Allow automatic quality upgrades until cutoff" />
							<UiButton type="submit" size="xs" variant="primary" :disabled="saving">
								{{ saving ? "Saving…" : editingProfileId ? "Update Profile" : "Add Profile" }}
							</UiButton>
						</div>
					</form>
				</template>

				<template v-else-if="activeTab === 'formats'">
					<ul v-if="customFormats.length > 0" class="divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/70 bg-flixer-background/40">
						<li v-for="cf in customFormats" :key="cf.id" class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
							<div class="flex items-center gap-2">
								<span class="font-semibold text-flixer-text">{{ cf.name }}</span>
								<StatusPill tone="neutral">{{ cf.mediaType }}</StatusPill>
								<span class="text-flixer-muted">{{ cf.specifications?.length ?? 0 }} spec(s)</span>
							</div>
							<UiButton size="xs" variant="danger" @click="deleteCustomFormat(cf.id)">Delete</UiButton>
						</li>
					</ul>
					<p v-else class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 px-4 py-5 text-center text-xs text-flixer-muted">
						No Custom Formats configured yet.
					</p>

					<form class="space-y-3 rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-4" @submit.prevent="importTrashFormat">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<p class="text-xs font-semibold text-flixer-text">Import TRaSH Guides Custom Format JSON</p>
							<UiSelect
								v-model="trashMediaType"
								:options="[
									{ value: 'movie', label: 'Movies' },
									{ value: 'series', label: 'TV Shows' },
									{ value: 'music', label: 'Music' },
									{ value: 'book', label: 'Books' },
								]"
								class="w-36"
							/>
						</div>
						<textarea
							v-model="trashJson"
							rows="5"
							placeholder='{"name": "x265 (HD)", "specifications": [...]}'
							class="w-full rounded border border-flixer-border bg-flixer-background p-2.5 font-mono text-xs text-flixer-text placeholder:text-flixer-muted focus:border-flixer-accent focus:outline-none"
						/>
						<div class="flex justify-end">
							<UiButton type="submit" size="xs" variant="primary" :disabled="saving || !trashJson.trim()">
								{{ saving ? "Importing…" : "Import JSON" }}
							</UiButton>
						</div>
					</form>
				</template>

				<template v-else>
					<ul v-if="releaseProfiles.length > 0" class="divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/70 bg-flixer-background/40">
						<li v-for="rp in releaseProfiles" :key="rp.id" class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
							<div class="min-w-0">
								<div class="flex items-center gap-2">
									<span class="font-semibold text-flixer-text">{{ rp.name }}</span>
									<StatusPill tone="neutral">{{ rp.mediaType }}</StatusPill>
								</div>
								<p class="mt-0.5 text-[11px] text-flixer-muted">
									Must: {{ rp.requiredTerms?.join(", ") || "any" }} · Ignore: {{ rp.ignoredTerms?.join(", ") || "none" }}
								</p>
							</div>
							<UiButton size="xs" variant="danger" @click="deleteReleaseProfile(rp.id)">Delete</UiButton>
						</li>
					</ul>
					<p v-else class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 px-4 py-5 text-center text-xs text-flixer-muted">
						No Release Profiles configured yet.
					</p>

					<form class="space-y-3 rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-4" @submit.prevent="saveReleaseProfile">
						<p class="text-xs font-semibold text-flixer-text">New Release Profile</p>
						<div class="grid gap-3 sm:grid-cols-2">
							<TextInput v-model="releaseForm.name" label="Name" placeholder="Prefer x265 / Block CAM" />
							<label class="block text-xs font-medium text-flixer-muted">
								<span>Media Type</span>
								<UiSelect
									v-model="releaseForm.mediaType"
									:options="[
										{ value: 'movie', label: 'Movies' },
										{ value: 'series', label: 'TV Shows' },
										{ value: 'music', label: 'Music' },
										{ value: 'book', label: 'Books' },
									]"
									class="mt-1.5"
								/>
							</label>
							<TextInput v-model="releaseForm.requiredTermsText" label="Must Contain (comma-separated)" placeholder="x265, hevc" />
							<TextInput v-model="releaseForm.ignoredTermsText" label="Must Not Contain (comma-separated)" placeholder="cam, ts, screener" />
							<TextInput v-model="releaseForm.minSizeMb" label="Min Size (MB)" placeholder="100" />
							<TextInput v-model="releaseForm.maxSizeMb" label="Max Size (MB)" placeholder="15000" />
						</div>
						<div class="flex justify-end">
							<UiButton type="submit" size="xs" variant="primary" :disabled="saving">
								{{ saving ? "Saving…" : "Add Release Profile" }}
							</UiButton>
						</div>
					</form>
				</template>
			</div>

			<div class="flixer-modal-actions mt-4 flex justify-end">
				<UiButton type="button" variant="secondary" @click="close(false)">Close</UiButton>
			</div>
		</ModalContent>
	</ModalRoot>
</template>
