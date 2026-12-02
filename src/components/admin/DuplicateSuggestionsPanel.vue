<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { listMediaLibraries, scanMediaLibrary, type MediaLibrary } from "../../api";
import { listDuplicateSuggestions, type DuplicateSuggestionsPage } from "../../api/duplicateSuggestions";
import { describeRequestError } from "../../composables/useProfile";
import { catchError } from "../../utils/catchError";
import UiButton from "../ui/UiButton.vue";
import UiSelect from "../ui/UiSelect.vue";
import AdminSection from "./AdminSection.vue";
import StatusPill from "./StatusPill.vue";

const PAGE_SIZE = 25;
const result = ref<DuplicateSuggestionsPage>({ items: [], total: 0, page: 1, size: PAGE_SIZE });
const loading = ref(false);
const libraries = ref<MediaLibrary[]>([]);
const hashLibraryId = ref("");
const hashScanBusy = ref(false);
const notice = ref("");
const error = ref("");

const libraryNames = computed(() => new Map(libraries.value.map((lib) => [lib.id, lib.name])));

function libraryLabel(id: string): string {
	return libraryNames.value.get(id) ?? id;
}

async function load(page = 1) {
	loading.value = true;
	const [failure, data] = await catchError(listDuplicateSuggestions(page, PAGE_SIZE));
	loading.value = false;
	if (failure) {
		error.value = describeRequestError(failure);
		return;
	}
	result.value = data;
	error.value = "";
}

function refresh() {
	void load(result.value.page);
}

function previousPage() {
	void load(result.value.page - 1);
}

function nextPage() {
	void load(result.value.page + 1);
}

function typeLabel(type: string): string {
	return type.replaceAll("_", " ");
}

function pageCount(total: number, size: number): number {
	return Math.max(1, Math.ceil(total / size));
}

async function scanFiles() {
	if (!hashLibraryId.value || hashScanBusy.value) return;
	hashScanBusy.value = true;
	try {
		await scanMediaLibrary(hashLibraryId.value, false, false, ["hashes"]);
		error.value = "";
		notice.value = "File hash scan queued. Refresh suggestions after the library scan completes.";
	} catch (cause) {
		error.value = describeRequestError(cause, "Could not queue file hash scan.");
	} finally {
		hashScanBusy.value = false;
	}
}

onMounted(() => {
	void load();
	void listMediaLibraries()
		.then((items) => {
			libraries.value = items;
			hashLibraryId.value = items[0]?.id ?? "";
		})
		.catch(() => undefined);
});
</script>

<template>
	<AdminSection
		title="Duplicate suggestions"
		description="Exact provider identity and file-content matches within the same library and media type. Titles and years are context only; no records or playback behavior are changed."
		icon="lucide:copy-check"
	>
		<div class="mb-4 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
			<label class="flex min-w-48 flex-col gap-1 text-xs font-medium text-flixer-muted">
				Library for hash scan
				<UiSelect
					v-model="hashLibraryId"
					:options="libraries.map((library) => ({ value: library.id, label: library.name }))"
					aria-label="Library"
				/>
			</label>
			<div class="flex flex-wrap items-center gap-2">
				<UiButton type="button" variant="primary" size="xs" :disabled="!hashLibraryId || hashScanBusy" @click="scanFiles">
					<Icon icon="lucide:fingerprint" class="size-3.5" aria-hidden="true" />
					<span>{{ hashScanBusy ? "Queueing…" : "Calculate file hashes" }}</span>
				</UiButton>
				<UiButton type="button" variant="secondary" size="xs" :disabled="loading" @click="refresh">
					<Icon icon="lucide:refresh-cw" class="size-3.5" :class="loading && 'animate-spin'" aria-hidden="true" />
					<span>{{ loading ? "Checking…" : "Refresh" }}</span>
				</UiButton>
			</div>
		</div>

		<p v-if="notice" class="mb-4 rounded-lg border border-flixer-accent/30 bg-flixer-primary/10 px-3 py-2 text-xs text-flixer-text" role="status">
			{{ notice }}
		</p>
		<p v-if="error" class="mb-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200" role="alert">
			{{ error }}
		</p>

		<div v-else-if="loading && !result.items.length" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-6 text-center text-xs text-flixer-muted" role="status">
			Loading suggestions…
		</div>
		<div v-else-if="!result.total" class="rounded-xl border border-dashed border-flixer-border/70 p-8 text-center">
			<span class="mx-auto flex size-10 items-center justify-center rounded-xl bg-flixer-primary/15 text-flixer-accent ring-1 ring-flixer-accent/20">
				<Icon icon="lucide:check-circle-2" class="size-5" aria-hidden="true" />
			</span>
			<p class="mt-3 text-sm font-semibold text-flixer-text">No duplicate suggestions found</p>
			<p class="mt-1 text-xs text-flixer-muted">No exact provider ID or file-content matches were detected across your scanned items.</p>
		</div>

		<div v-else class="flex flex-col gap-3">
			<section
				v-for="suggestion in result.items"
				:key="`${suggestion.libraryId}:${suggestion.type}:${suggestion.provider}:${suggestion.providerId}`"
				class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 transition hover:border-flixer-accent/40"
			>
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div class="flex min-w-0 items-start gap-3">
						<span class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-flixer-primary/15 text-flixer-accent ring-1 ring-flixer-accent/20">
							<Icon :icon="suggestion.kind === 'fileHash' ? 'lucide:file-check-2' : 'lucide:fingerprint'" class="size-4" aria-hidden="true" />
						</span>
						<div class="min-w-0">
							<h3 class="break-words font-mono text-xs font-semibold text-flixer-text sm:text-sm" :title="suggestion.providerId">
								{{ suggestion.kind === "fileHash" ? `SHA-256:${suggestion.providerId.slice(0, 16)}…` : `${suggestion.provider}:${suggestion.providerId}` }}
							</h3>
							<p class="mt-0.5 text-xs text-flixer-muted">
								<span class="capitalize">{{ typeLabel(suggestion.type) }}</span> · {{ suggestion.itemCount }} items · {{ libraryLabel(suggestion.libraryId) }}
							</p>
						</div>
					</div>
					<StatusPill :tone="suggestion.kind === 'fileHash' ? 'warn' : 'accent'">
						{{ suggestion.kind === "fileHash" ? "Identical file content" : "Exact provider ID" }}
					</StatusPill>
				</div>

				<ul class="mt-3 divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/50 bg-flixer-surface/50 px-3">
					<li v-for="item in suggestion.items" :key="item.id" class="py-2.5">
						<p class="break-words text-xs font-semibold text-flixer-text sm:text-sm">
							{{ item.title }}<span v-if="item.year" class="font-normal text-flixer-muted"> ({{ item.year }})</span>
						</p>
						<p class="mt-0.5 break-all font-mono text-[11px] text-flixer-muted">{{ item.path }}</p>
					</li>
				</ul>
				<p v-if="suggestion.itemsTruncated" class="mt-2 text-xs text-flixer-muted">Showing 10 of {{ suggestion.itemCount }} matching items.</p>
			</section>

			<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-flixer-border/60 bg-flixer-background/40 px-4 py-3 text-xs text-flixer-muted">
				<span>{{ result.total }} suggestion groups · page {{ result.page }} of {{ pageCount(result.total, result.size) }}</span>
				<div class="flex gap-2">
					<UiButton type="button" variant="secondary" size="xs" :disabled="loading || result.page <= 1" @click="previousPage">Previous</UiButton>
					<UiButton type="button" variant="secondary" size="xs" :disabled="loading || result.page >= pageCount(result.total, result.size)" @click="nextPage">Next</UiButton>
				</div>
			</div>
		</div>
	</AdminSection>
</template>
