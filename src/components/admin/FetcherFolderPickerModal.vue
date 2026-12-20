<script setup lang="ts">
import { Button } from "@ui-sdk/vue/button";
import { Input } from "@ui-sdk/vue/input";
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from "@kolirt/vue-modal";
import { computed, onMounted, ref } from "vue";
import { apiRequest } from "../../api";
import { notify } from "../../composables/notify";
import { describeRequestError } from "../../composables/useProfile";
import { catchError } from "../../utils/catchError";

defineOptions({ modalGroup: "default" });

interface DownloadRoot {
	id: string;
	name: string;
	path: string;
}

interface FolderBrowseResult {
	path: string;
	fullPath: string;
	parent: string | null;
	directories: string[];
}

const props = defineProps<{
	initialPath?: string;
	persist?: boolean;
	title?: string;
	description?: string;
	actionLabel?: string;
}>();
const { close, confirm } = useModalContext<string>();

const roots = ref<DownloadRoot[]>([]);
const rootId = ref("");
const relPath = ref("");
const pathInput = ref("/");
const parentPath = ref<string | null>(null);
const directories = ref<string[]>([]);
const loading = ref(false);
const saving = ref(false);
const error = ref("");

const currentRoot = computed(() => roots.value.find((r) => r.id === rootId.value) ?? null);
const currentFullPath = computed(() => {
	const base = currentRoot.value?.path.replace(/\/+$/g, "") ?? "";
	if (!base) return "/";
	return relPath.value ? `${base}/${relPath.value}` : base;
});

function normalizeRel(value: string): string {
	return value.trim().replace(/^\/+|\/+$/g, "");
}

async function openRoot(id: string, targetRel = "") {
	rootId.value = id;
	await browse(targetRel);
}

async function browse(nextRel = relPath.value) {
	if (!rootId.value) return;
	loading.value = true;
	error.value = "";
	const normalized = normalizeRel(nextRel);
	const qs = `?rootId=${encodeURIComponent(rootId.value)}&path=${encodeURIComponent(normalized)}`;
	const [err, res] = await catchError(
		apiRequest<FolderBrowseResult>({ method: "GET", url: `/admin/fetcher/settings/folders${qs}` }),
	);
	loading.value = false;
	if (err || !res) {
		error.value = describeRequestError(err, "Could not browse folder");
		return;
	}
	relPath.value = res.data.path;
	pathInput.value = res.data.path ? `/${res.data.path}` : "/";
	parentPath.value = res.data.parent;
	directories.value = res.data.directories;
}

function showRoots() {
	rootId.value = "";
	relPath.value = "";
	pathInput.value = "/";
	parentPath.value = null;
	directories.value = [];
	error.value = "";
}

function openDir(name: string) {
	const next = relPath.value ? `${relPath.value}/${name}` : name;
	void browse(next);
}

async function useCurrentFolder() {
	if (!rootId.value) return;
	const target = currentFullPath.value;
	if (props.persist === false) {
		confirm(target);
		return;
	}
	saving.value = true;
	const [err, res] = await catchError(
		apiRequest<{ downloadDir: string }>({
			method: "PATCH",
			url: "/admin/fetcher/settings/download-dir",
			data: { downloadDir: target },
		}),
	);
	saving.value = false;
	if (err) {
		error.value = describeRequestError(err, "Could not save download folder");
		notify.error(error.value);
		return;
	}
	const savedDir = res?.data.downloadDir ?? target;
	notify.success(`Download folder set to ${savedDir}`);
	confirm(savedDir);
}

onMounted(async () => {
	loading.value = true;
	const [err, res] = await catchError(
		apiRequest<DownloadRoot[]>({ method: "GET", url: "/admin/fetcher/settings/download-roots" }),
	);
	loading.value = false;
	if (err || !res) {
		error.value = describeRequestError(err, "Could not load download roots");
		return;
	}
	roots.value = res.data;
});
</script>

<template>
	<ModalRoot class="flex items-center justify-center p-4">
		<ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col rounded border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
			<header class="flixer-modal-header flex shrink-0 items-start justify-between gap-4">
				<div>
					<ModalTitle class="text-xl font-semibold">{{ props.title || "Browse Download Folder" }}</ModalTitle>
					<ModalDescription class="mt-1 text-sm text-flixer-muted">
						{{ props.description || "Choose a folder inside the Default Download Folder or one of your connected shares." }}
					</ModalDescription>
				</div>
				<Button
					class="grid size-8 shrink-0 place-items-center rounded border-0 bg-transparent p-0 text-flixer-muted transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
					aria-label="Close"
					type="button"
					@click="close()"
				>
					<Icon icon="lucide:x" class="size-5" aria-hidden="true" />
				</Button>
			</header>

			<div v-if="!rootId" class="mt-5 min-h-0 flex-1 overflow-y-auto">
				<p class="text-sm font-medium text-flixer-muted">Choose a download root or share</p>
				<p v-if="error" class="mt-2 text-xs text-red-300">{{ error }}</p>
				<p v-if="loading" class="mt-3 text-sm text-flixer-muted">Loading roots…</p>
				<ul v-else class="mt-3 grid gap-2">
					<li v-for="root in roots" :key="root.id">
						<Button
							class="block h-auto w-full rounded border border-flixer-border bg-flixer-background/70 px-4 py-3 text-left text-flixer-text transition hover:border-flixer-accent/50 hover:bg-white/5"
							type="button"
							@click="openRoot(root.id)"
						>
							<span class="block font-medium">{{ root.name }}</span>
							<span class="mt-1 block truncate font-mono text-sm text-flixer-muted">{{ root.path }}</span>
							<span v-if="props.initialPath && (props.initialPath === root.path || props.initialPath.startsWith(`${root.path}/`))" class="mt-1 block text-xs text-flixer-accent">
								Current: {{ props.initialPath }}
							</span>
						</Button>
					</li>
				</ul>
			</div>

			<template v-else>
				<form class="mt-5 flex shrink-0 gap-2" @submit.prevent="browse(pathInput)">
					<Input
						v-model="pathInput"
						aria-label="Folder path"
						class="h-auto min-w-0 flex-1 rounded border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text outline-none transition focus:border-flixer-accent"
					/>
					<Button
						class="h-auto shrink-0 rounded border border-flixer-border bg-transparent px-4 py-2 text-sm font-medium text-flixer-text transition hover:bg-white/10 disabled:opacity-50"
						type="submit"
						:disabled="loading"
					>
						Browse
					</Button>
				</form>

				<section class="mt-3 flex min-h-64 flex-1 flex-col overflow-hidden rounded border border-flixer-border">
					<div class="flex shrink-0 items-center justify-between gap-3 border-b border-flixer-border px-4 py-3">
						<div class="min-w-0">
							<p class="text-sm font-medium">Current Folder</p>
							<p class="mt-0.5 truncate font-mono text-sm text-flixer-muted">{{ currentFullPath }}</p>
							<p v-if="error" class="mt-1 text-xs text-red-300">{{ error }}</p>
						</div>
						<div class="flex shrink-0 items-center gap-1">
							<Button
								class="h-auto rounded border-0 bg-transparent px-2 py-1.5 text-sm text-flixer-muted transition hover:bg-white/10 hover:text-white"
								type="button"
								@click="showRoots"
							>
								Roots
							</Button>
							<Button
								class="inline-flex h-auto items-center gap-1 rounded border-0 bg-transparent px-2 py-1.5 text-sm text-flixer-muted transition hover:bg-white/10 hover:text-white disabled:opacity-40"
								aria-label="Up"
								title="Up"
								type="button"
								:disabled="parentPath === null || loading"
								@click="parentPath !== null && browse(parentPath)"
							>
								<Icon icon="lucide:arrow-up" class="size-4" aria-hidden="true" />
								<span>Up</span>
							</Button>
							<Button
								class="grid size-9 place-items-center rounded border-0 bg-transparent p-0 text-flixer-muted transition hover:bg-white/10 hover:text-white disabled:opacity-40"
								aria-label="Refresh"
								title="Refresh"
								type="button"
								:disabled="loading"
								@click="browse(relPath)"
							>
								<Icon icon="lucide:refresh-cw" class="size-4" aria-hidden="true" />
							</Button>
						</div>
					</div>

					<ul class="min-h-0 flex-1 overflow-y-auto p-2" aria-label="Current Folder">
						<li v-if="loading" class="px-3 py-4 text-sm text-flixer-muted">Loading folders…</li>
						<li v-else-if="directories.length === 0" class="px-3 py-4 text-sm text-flixer-muted">No sub-folders.</li>
						<li
							v-for="dir in directories"
							v-else
							:key="dir"
							class="flex items-center gap-2 rounded px-2 py-1 transition hover:bg-white/5"
						>
							<Icon icon="lucide:folder" class="size-5 shrink-0 text-flixer-muted" aria-hidden="true" />
							<Button
								class="block h-auto min-w-0 flex-1 truncate rounded-none border-0 bg-transparent px-0 py-1 text-left text-sm text-flixer-text transition hover:bg-transparent hover:text-flixer-accent disabled:opacity-50"
								type="button"
								@click="openDir(dir)"
							>
								{{ dir }}
							</Button>
						</li>
					</ul>
				</section>

				<footer class="flixer-modal-actions mt-4 flex shrink-0 flex-wrap items-center justify-between gap-3">
					<p class="text-sm text-flixer-muted">Open a sub-folder or use the current folder</p>
					<div class="flex justify-end gap-2">
						<Button
							class="h-auto rounded border border-flixer-border bg-transparent px-4 py-2 text-sm font-medium text-flixer-text transition hover:bg-white/10"
							type="button"
							:disabled="saving"
							@click="close()"
						>
							Cancel
						</Button>
						<Button
							class="h-auto rounded border-0 bg-flixer-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-flixer-primary/80 disabled:opacity-50"
							type="button"
							:disabled="saving"
							@click="useCurrentFolder"
						>
							{{ saving ? "Saving…" : props.actionLabel || "Use Current Folder" }}
						</Button>
					</div>
				</footer>
			</template>
		</ModalContent>
	</ModalRoot>
</template>
