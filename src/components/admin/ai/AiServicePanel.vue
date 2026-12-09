<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { AiAdminConfiguration, AiAdminStatus } from "../../../api/admin";
import AdminSection from "../AdminSection.vue";
import UiButton from "../../ui/UiButton.vue";

const props = defineProps<{
	status: AiAdminStatus | null;
	configuration: AiAdminConfiguration;
	retrying: boolean;
	saving: boolean;
	downloadingTarget: string | null;
	aiGpuLocked: boolean;
}>();

const emit = defineEmits<{
	retryModel: [];
	downloadModel: [target: "radio_dj" | "karaoke" | "lyrics_sync" | "recommender"];
}>();

const { t } = useI18n();

const serviceState = computed(() => {
	if (!props.status?.available) return t("admin.ai.unavailable");
	if (!props.status.service?.enabled) return t("admin.ai.disabled");
	if (props.status.service?.loadingProfile) return t("admin.ai.loadingModel", { profile: props.status.service.loadingProfile });
	if (props.status.service?.activeProfile === "classic") return t("admin.ai.classicActive");
	if (props.status.service?.modelReady) return "Loaded";
	return t("admin.ai.fallback");
});

function formatMemory(bytes: number | undefined): string {
	return typeof bytes === "number" && Number.isFinite(bytes) ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : "—";
}
</script>

<template>
	<AdminSection :title="t('admin.ai.serviceTitle')" :description="t('admin.ai.serviceDescription')" icon="lucide:cpu">
		<template #actions>
			<span
				class="rounded-full border px-2.5 py-1 text-xs font-medium"
				:class="status?.available ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'"
			>
				{{ status?.available ? t("admin.ai.connected") : t("admin.ai.disconnected") }}
			</span>
		</template>

		<div v-if="status" class="space-y-4">
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.availableMemory") }}</span>
					<span class="mt-1 block text-sm font-semibold">{{ formatMemory(status.service?.availableMemoryBytes) }}</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.computeMode") }}</span>
					<span class="mt-1 block text-sm font-semibold uppercase">{{ status.service?.gpu?.computeMode ?? configuration.computeMode ?? "auto" }}</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.cudaVersion") }}</span>
					<span class="mt-1 block text-sm font-semibold">{{ status.service?.gpu?.installedCudaVersion ?? (status.service?.gpu?.gpuDetected ? "Not installed" : "CPU") }}</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.activeProfile") }}</span>
					<span class="mt-1 block text-sm font-semibold">{{ status.service?.activeProfile ?? "—" }}</span>
				</div>
			</div>

			<div class="grid gap-3 sm:grid-cols-2">
				<div class="flex flex-col justify-between rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<div class="flex items-start justify-between gap-2">
						<span class="text-sm font-semibold">Recommendations</span>
						<span
							class="shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium"
							:class="status.service?.modelReady ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'"
						>
							{{ serviceState }}
						</span>
					</div>
					<div class="mt-2 flex items-end justify-between gap-2">
						<div class="min-w-0 space-y-0.5 text-xs text-flixer-muted">
							<p class="truncate">Profile: {{ status.service?.activeProfile ?? "—" }} · Download: {{ status.service?.downloadState ?? "—" }}</p>
							<p>{{ t("admin.ai.cachedUsers") }}: {{ status.service?.recommendationCache?.entries ?? 0 }}</p>
						</div>
						<UiButton variant="outline" size="xs" :disabled="!configuration.enabled || retrying || saving || aiGpuLocked" @click="emit('retryModel')">
							{{ retrying ? "Loading…" : status.service?.modelReady ? "Reload" : "Load" }}
						</UiButton>
					</div>
				</div>

				<div class="flex flex-col justify-between rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<div class="flex items-start justify-between gap-2">
						<span class="text-sm font-semibold">Karaoke Separation</span>
						<span
							class="shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium"
							:class="status.service?.karaoke?.enabled ? (status.service?.karaoke?.modelLoaded ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-white/15 bg-white/5 text-flixer-muted') : 'border-amber-400/30 bg-amber-400/10 text-amber-200'"
						>
							{{ !status.service?.karaoke?.enabled ? "Disabled" : status.service?.karaoke?.modelLoaded ? "Loaded" : "Idle (on-demand)" }}
						</span>
					</div>
					<div class="mt-2 flex items-end justify-between gap-2">
						<div class="min-w-0 space-y-0.5 text-xs text-flixer-muted">
							<p class="truncate">Model: {{ status.service?.karaoke?.model ?? "—" }}</p>
							<p>Cached tracks: {{ status.service?.karaoke?.cachedTracks ?? 0 }} · Active jobs: {{ status.service?.karaoke?.activeJobs ?? 0 }}</p>
						</div>
						<UiButton
							v-if="status.service?.karaoke?.enabled"
							variant="outline"
							size="xs"
							:disabled="downloadingTarget !== null || aiGpuLocked"
							@click="emit('downloadModel', 'karaoke')"
						>
							{{ downloadingTarget === "karaoke" ? "Loading…" : status.service?.karaoke?.modelLoaded ? "Reload" : "Load" }}
						</UiButton>
					</div>
				</div>

				<div class="flex flex-col justify-between rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<div class="flex items-start justify-between gap-2">
						<span class="text-sm font-semibold">Lyrics Sync (Whisper)</span>
						<span
							class="shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium"
							:class="status.service?.lyricsSync?.enabled === false ? 'border-amber-400/30 bg-amber-400/10 text-amber-200' : status.service?.lyricsSync?.modelLoaded ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-white/15 bg-white/5 text-flixer-muted'"
						>
							{{ status.service?.lyricsSync?.enabled === false ? "Disabled" : status.service?.lyricsSync?.modelLoaded ? "Loaded" : "Idle (on-demand)" }}
						</span>
					</div>
					<div class="mt-2 flex items-end justify-between gap-2">
						<div class="min-w-0 space-y-0.5 text-xs text-flixer-muted">
							<p class="truncate">Model: {{ status.service?.lyricsSync?.model ?? "—" }} ({{ status.service?.lyricsSync?.computeType ?? "auto" }})</p>
							<p>Active jobs: {{ status.service?.lyricsSync?.activeJobs ?? 0 }}</p>
						</div>
						<UiButton
							v-if="status.service?.lyricsSync?.enabled !== false"
							variant="outline"
							size="xs"
							:disabled="downloadingTarget !== null || aiGpuLocked"
							@click="emit('downloadModel', 'lyrics_sync')"
						>
							{{ downloadingTarget === "lyrics_sync" ? "Loading…" : status.service?.lyricsSync?.modelLoaded ? "Reload" : "Load" }}
						</UiButton>
					</div>
				</div>

				<div class="flex flex-col justify-between rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<div class="flex items-start justify-between gap-2">
						<span class="text-sm font-semibold">Radio DJ (LLM)</span>
						<span
							class="shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium"
							:class="status.service?.radioDj?.modelLoaded ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : status.service?.radioDj?.modelFilePresent ? 'border-white/15 bg-white/5 text-flixer-muted' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'"
						>
							{{ status.service?.radioDj?.modelLoaded ? "Loaded" : status.service?.radioDj?.modelFilePresent ? "Idle (on-demand)" : "Not downloaded" }}
						</span>
					</div>
					<div class="mt-2 flex items-end justify-between gap-2">
						<div class="min-w-0 space-y-0.5 text-xs text-flixer-muted">
							<p class="truncate">Model: {{ status.service?.radioDj?.modelName ?? "—" }}</p>
							<p>llama.cpp: {{ status.service?.radioDj?.llamaCppAvailable ? "Available" : "Unavailable" }}</p>
						</div>
						<UiButton variant="outline" size="xs" :disabled="downloadingTarget !== null" @click="emit('downloadModel', 'radio_dj')">
							{{ downloadingTarget === "radio_dj" ? "Loading…" : status.service?.radioDj?.modelFilePresent ? "Reload" : "Load" }}
						</UiButton>
					</div>
				</div>

				<div class="flex flex-col justify-between rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<div class="flex items-start justify-between gap-2">
						<span class="text-sm font-semibold">Radio Voice (Piper TTS)</span>
						<span
							class="shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium"
							:class="status.service?.radioTts?.piperAvailable ? ((status.service?.radioTts?.loadedVoices?.length ?? 0) > 0 ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-white/15 bg-white/5 text-flixer-muted') : 'border-amber-400/30 bg-amber-400/10 text-amber-200'"
						>
							{{ !status.service?.radioTts?.piperAvailable ? "Unavailable" : (status.service?.radioTts?.loadedVoices?.length ?? 0) > 0 ? "Loaded" : "Idle (on-demand)" }}
						</span>
					</div>
					<div class="mt-2 flex items-end justify-between gap-2">
						<div class="min-w-0 space-y-0.5 text-xs text-flixer-muted">
							<p class="truncate">Voices: {{ (status.service?.radioTts?.loadedVoices?.length ?? 0) > 0 ? status.service?.radioTts?.loadedVoices?.join(", ") : "None loaded" }}</p>
							<p>Piper TTS: {{ status.service?.radioTts?.piperAvailable ? "Available" : "Unavailable" }}</p>
						</div>
					</div>
				</div>
			</div>
		</div>

		<p v-if="status?.service?.fallbackReason" class="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-100">
			{{ status.service.fallbackReason }}
		</p>
	</AdminSection>
</template>
