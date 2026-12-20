<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from "@kolirt/vue-modal";
import { onMounted, ref } from "vue";
import { apiRequest } from "../../api";
import { notify } from "../../composables/notify";
import { describeRequestError } from "../../composables/useProfile";
import { catchError } from "../../utils/catchError";
import UiButton from "../ui/UiButton.vue";
import { openAdminDocPopup } from "./adminHelp";
import StatusPill from "./StatusPill.vue";

defineOptions({ modalGroup: "default" });

interface HistoryRow {
	id: string;
	eventType: string;
	releaseTitle: string;
	protocol: string;
	quality?: string | null;
	createdAt: string;
}

interface BlocklistRow {
	id: string;
	releaseTitle: string;
	protocol: string;
	reason: string;
	createdAt: string;
}

const { close } = useModalContext<boolean>();

const activeTab = ref<"history" | "blocklist">("history");
const loading = ref(true);
const history = ref<HistoryRow[]>([]);
const blocklist = ref<BlocklistRow[]>([]);

async function loadData() {
	loading.value = true;
	const [hRes, bRes] = await Promise.all([
		catchError(apiRequest<HistoryRow[]>({ method: "GET", url: "/admin/fetcher/settings/history" })),
		catchError(apiRequest<BlocklistRow[]>({ method: "GET", url: "/admin/fetcher/settings/blocklist" })),
	]);
	loading.value = false;
	history.value = hRes[1]?.data ?? [];
	blocklist.value = bRes[1]?.data ?? [];
}

async function removeBlocklist(id: string) {
	const [err] = await catchError(apiRequest({ method: "DELETE", url: `/admin/fetcher/settings/blocklist/${id}` }));
	if (err) {
		notify.error(describeRequestError(err, "Failed to remove blocklist item."));
		return;
	}
	notify.success("Removed from blocklist.");
	await loadData();
}

function formatTime(iso: string): string {
	const d = new Date(iso);
	return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

onMounted(loadData);
</script>

<template>
	<ModalRoot class="flex items-center justify-center p-4">
		<ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col rounded border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
			<header class="flixer-modal-header flex items-start justify-between gap-3">
				<div>
					<ModalTitle class="shrink-0 text-lg font-semibold">Activity History &amp; Blocklist</ModalTitle>
					<ModalDescription class="mt-1 shrink-0 text-sm text-flixer-muted">
						Review grabbed/imported releases and manage blocklisted transfers.
					</ModalDescription>
				</div>
				<a
					href="/admin/docs/fetcherQueue"
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border border-flixer-border/40 bg-flixer-surface/60 text-flixer-muted transition hover:border-flixer-accent/40 hover:bg-flixer-primary/15 hover:text-flixer-accent"
					title="Open Downloads & Queue documentation"
					aria-label="Open Downloads & Queue documentation"
					@click.prevent="openAdminDocPopup('fetcherQueue')"
				>
					<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5m0 4h.01" /></svg>
				</a>
			</header>

			<div class="mt-4 flex w-full gap-1 rounded-lg border border-flixer-border/70 bg-flixer-background/60 p-1">
				<button
					type="button"
					class="flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition"
					:class="activeTab === 'history' ? 'bg-flixer-primary text-white shadow-sm' : 'text-flixer-muted hover:bg-white/5 hover:text-flixer-text'"
					@click="activeTab = 'history'"
				>
					History ({{ history.length }})
				</button>
				<button
					type="button"
					class="flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition"
					:class="activeTab === 'blocklist' ? 'bg-flixer-primary text-white shadow-sm' : 'text-flixer-muted hover:bg-white/5 hover:text-flixer-text'"
					@click="activeTab = 'blocklist'"
				>
					Blocklist ({{ blocklist.length }})
				</button>
			</div>

			<div class="mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
				<p v-if="loading" class="py-8 text-center text-xs text-flixer-muted">Loading...</p>

				<template v-else-if="activeTab === 'history'">
					<p v-if="history.length === 0" class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 px-4 py-6 text-center text-xs text-flixer-muted">
						No release history recorded yet.
					</p>
					<ul v-else class="divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/70 bg-flixer-background/40">
						<li v-for="h in history" :key="h.id" class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
							<div class="min-w-0 flex-1">
								<p class="truncate font-medium text-flixer-text">{{ h.releaseTitle }}</p>
								<p class="mt-0.5 text-[11px] text-flixer-muted">
									{{ h.protocol }} · {{ h.quality || "Unknown" }} · {{ formatTime(h.createdAt) }}
								</p>
							</div>
							<StatusPill :tone="h.eventType === 'imported' ? 'good' : h.eventType === 'failed' ? 'bad' : 'accent'">
								{{ h.eventType }}
							</StatusPill>
						</li>
					</ul>
				</template>

				<template v-else>
					<p v-if="blocklist.length === 0" class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 px-4 py-6 text-center text-xs text-flixer-muted">
						No blocklisted releases.
					</p>
					<ul v-else class="divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/70 bg-flixer-background/40">
						<li v-for="b in blocklist" :key="b.id" class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
							<div class="min-w-0 flex-1">
								<p class="truncate font-medium text-flixer-text">{{ b.releaseTitle }}</p>
								<p class="mt-0.5 text-[11px] text-flixer-muted">{{ b.protocol }} · {{ b.reason }} · {{ formatTime(b.createdAt) }}</p>
							</div>
							<UiButton size="xs" variant="danger" @click="removeBlocklist(b.id)">Unblock</UiButton>
						</li>
					</ul>
				</template>
			</div>

			<div class="flixer-modal-actions mt-4 flex justify-end">
				<UiButton type="button" variant="secondary" @click="close(false)">Close</UiButton>
			</div>
		</ModalContent>
	</ModalRoot>
</template>
