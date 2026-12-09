<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { AiActivityEvent, AiAdminStatus, AiGpuStatus } from "../../../api/admin";
import AdminSection from "../AdminSection.vue";
import UiButton from "../../ui/UiButton.vue";
import UiSelect from "../../ui/UiSelect.vue";

const props = defineProps<{
	status: AiAdminStatus | null;
	gpuStatus: AiGpuStatus | null;
	events: AiActivityEvent[];
	paused: boolean;
}>();

const emit = defineEmits<{
	"update:paused": [value: boolean];
}>();

const { t } = useI18n();
const levelFilter = ref<"all" | "info" | "warning" | "error">("all");
const sourceFilter = ref<string>("all");
const searchQuery = ref<string>("");
const minClearedId = ref<number>(0);

const sources = computed(() => {
	const set = new Set<string>();
	for (const ev of props.events) {
		if (ev.source) set.add(ev.source);
	}
	return [{ value: "all", label: "All sources" }, ...Array.from(set).sort().map((s) => ({ value: s, label: s }))];
});

const filteredEvents = computed(() => {
	const q = searchQuery.value.trim().toLowerCase();
	return props.events
		.filter((ev) => ev.id > minClearedId.value)
		.filter((ev) => {
			if (levelFilter.value === "info") return ev.level === "info" || ev.level === "debug";
			if (levelFilter.value === "warning") return ev.level === "warning";
			if (levelFilter.value === "error") return ev.level === "error" || ev.level === "critical";
			return true;
		})
		.filter((ev) => sourceFilter.value === "all" || ev.source === sourceFilter.value)
		.filter((ev) => !q || ev.message.toLowerCase().includes(q) || (ev.source ?? "").toLowerCase().includes(q))
		.slice(-200)
		.reverse();
});

function eventColor(event: AiActivityEvent): string {
	if (event.level === "error" || event.level === "critical") return "text-red-300";
	if (event.level === "warning") return "text-amber-300";
	return "text-flixer-text/80";
}

function formatTime(value: string): string {
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString();
}

function clearView() {
	const maxId = props.events.reduce((max, ev) => (ev.id > max ? ev.id : max), 0);
	minClearedId.value = maxId;
}
</script>

<template>
	<AdminSection :title="t('admin.ai.activityTitle')" :description="t('admin.ai.activityDescription')" icon="lucide:activity">
		<template #actions>
			<div class="flex flex-wrap items-center gap-2">
				<span
					class="rounded-full border px-2 py-0.5 text-[11px] font-medium"
					:class="paused ? 'border-amber-400/30 bg-amber-400/10 text-amber-200' : 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'"
				>
					{{ paused ? "Paused" : "Live (WebSocket)" }}
				</span>
				<UiButton variant="outline" size="xs" @click="emit('update:paused', !paused)">
					{{ paused ? "Resume" : "Pause" }}
				</UiButton>
				<UiButton variant="outline" size="xs" @click="clearView">Clear</UiButton>
			</div>
		</template>

		<div class="space-y-4">
			<div class="grid gap-3 sm:grid-cols-3">
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3">
					<span class="block text-xs text-flixer-muted">Karaoke jobs</span>
					<span class="mt-1 block text-sm font-semibold">{{ status?.service?.karaoke?.activeJobs ?? 0 }} active</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3">
					<span class="block text-xs text-flixer-muted">Lyrics Sync jobs</span>
					<span class="mt-1 block text-sm font-semibold">{{ status?.service?.lyricsSync?.activeJobs ?? 0 }} active</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3">
					<span class="block text-xs text-flixer-muted">GPU library install</span>
					<span class="mt-1 block text-sm font-semibold">
						{{ gpuStatus?.status === "installing" ? `${gpuStatus.stage || "Installing"} (${gpuStatus.progress}%)` : gpuStatus?.status ?? "Idle" }}
					</span>
				</div>
			</div>

			<div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3">
				<div class="flex flex-wrap items-center gap-1.5">
					<button
						v-for="lvl in (['all', 'info', 'warning', 'error'] as const)"
						:key="lvl"
						type="button"
						class="rounded-md px-2.5 py-1 text-xs font-medium transition"
						:class="levelFilter === lvl ? 'bg-flixer-primary/20 text-flixer-accent border border-flixer-accent/40' : 'text-flixer-muted hover:text-white border border-transparent'"
						@click="levelFilter = lvl"
					>
						{{ lvl === "all" ? "All" : lvl === "info" ? "Info" : lvl === "warning" ? "Warnings" : "Errors" }}
					</button>
				</div>
				<div class="flex flex-wrap items-center gap-2">
					<UiSelect v-model="sourceFilter" :options="sources" class="w-40" />
					<input
						v-model="searchQuery"
						type="search"
						placeholder="Filter logs…"
						class="w-48 rounded border border-flixer-border bg-flixer-background px-2.5 py-1.5 text-xs text-flixer-text placeholder:text-flixer-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
					/>
				</div>
			</div>

			<p v-if="!filteredEvents.length" class="text-sm text-flixer-muted">{{ t("admin.ai.noActivity") }}</p>
			<div v-else class="max-h-[28rem] space-y-1.5 overflow-y-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3 font-mono text-xs">
				<div v-for="event in filteredEvents" :key="event.id" class="flex items-start gap-2.5 border-b border-white/[0.04] pb-1 last:border-b-0 last:pb-0">
					<span class="shrink-0 text-flixer-muted">{{ formatTime(event.timestamp) }}</span>
					<span class="shrink-0 uppercase font-semibold" :class="eventColor(event)">{{ event.level }}</span>
					<span v-if="event.source" class="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-flixer-muted">{{ event.source }}</span>
					<span class="min-w-0 break-words text-flixer-text/90">{{ event.message }}</span>
				</div>
			</div>
		</div>
	</AdminSection>
</template>
