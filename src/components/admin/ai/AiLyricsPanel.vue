<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { AiAdminConfiguration, AiAdminStatus, AiLyricsSyncComputeType, AiLyricsSyncModel } from "../../../api/admin";
import AdminSection from "../AdminSection.vue";
import AdminToggle from "../AdminToggle.vue";
import UiButton from "../../ui/UiButton.vue";
import UiSelect from "../../ui/UiSelect.vue";

const props = defineProps<{
	status: AiAdminStatus | null;
	configuration: AiAdminConfiguration;
	saving: boolean;
	downloadingTarget: string | null;
	aiGpuLocked: boolean;
}>();

const emit = defineEmits<{
	updateConfiguration: [next: AiAdminConfiguration];
	downloadModel: [target: "lyrics_sync"];
	notifyError: [message: string];
}>();

const { t } = useI18n();
const idleUnloadInput = ref(String(props.configuration.lyricsSyncIdleUnloadSeconds ?? 0));

watch(
	() => props.configuration.lyricsSyncIdleUnloadSeconds,
	(value) => {
		idleUnloadInput.value = String(value ?? 0);
	},
);

function saveIdleUnload() {
	const parsed = Number.parseInt(idleUnloadInput.value, 10);
	if (!Number.isInteger(parsed) || parsed < 0 || parsed > 86400) {
		emit("notifyError", "Idle unload timeout must be between 0 and 86400 seconds.");
		return;
	}
	emit("updateConfiguration", { ...props.configuration, lyricsSyncIdleUnloadSeconds: parsed });
}
</script>

<template>
	<AdminSection :title="t('admin.ai.lyricsTitle')" :description="t('admin.ai.lyricsDescription')" icon="lucide:captions">
		<template #actions>
			<UiButton
				v-if="status?.service?.lyricsSync?.enabled !== false"
				variant="outline"
				size="xs"
				:disabled="downloadingTarget !== null || aiGpuLocked"
				@click="emit('downloadModel', 'lyrics_sync')"
			>
				{{ downloadingTarget === "lyrics_sync" ? "Loading…" : status?.service?.lyricsSync?.modelLoaded ? "Reload model" : "Load model" }}
			</UiButton>
		</template>

		<div class="space-y-4">
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">Model status</span>
					<span class="mt-1 block text-sm font-semibold">
						{{ status?.service?.lyricsSync?.enabled === false ? "Disabled" : status?.service?.lyricsSync?.modelLoaded ? "Loaded" : "Idle (on-demand)" }}
					</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">Whisper model</span>
					<span class="mt-1 block text-sm font-semibold">{{ status?.service?.lyricsSync?.model ?? configuration.lyricsSyncModel ?? "base" }}</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">Compute precision</span>
					<span class="mt-1 block text-sm font-semibold uppercase">{{ status?.service?.lyricsSync?.computeType ?? configuration.lyricsSyncComputeType ?? "auto" }}</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">Active jobs</span>
					<span class="mt-1 block text-sm font-semibold">{{ status?.service?.lyricsSync?.activeJobs ?? 0 }}</span>
				</div>
			</div>

			<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4">
				<AdminToggle
					:model-value="configuration.lyricsSyncEnabled ?? true"
					label="Enable AI Lyrics Sync (Whisper)"
					description="Allow word-by-word lyrics alignment and transcription using Whisper in flixer-ai."
					:disabled="saving || !status || aiGpuLocked"
					@update:model-value="emit('updateConfiguration', { ...configuration, lyricsSyncEnabled: $event })"
				/>
			</div>

			<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 space-y-4">
				<div>
					<h3 class="text-sm font-semibold text-white">Whisper Model &amp; Precision</h3>
					<p class="mt-0.5 text-xs text-flixer-muted">Balance word-timing accuracy, VRAM usage, and transcription speed.</p>
				</div>
				<div class="grid gap-4 sm:grid-cols-2">
					<label class="block">
						<span class="text-sm font-medium">Whisper model size</span>
						<span class="mt-1 block text-xs text-flixer-muted">Larger models improve alignment accuracy at higher memory and compute cost.</span>
						<UiSelect
							:model-value="configuration.lyricsSyncModel ?? 'base'"
							:disabled="saving || !status || aiGpuLocked"
							:options="[
								{ value: 'tiny', label: 'tiny (Fastest, ~75 MB)' },
								{ value: 'base', label: 'base (Balanced default, ~145 MB)' },
								{ value: 'small', label: 'small (Higher accuracy, ~480 MB)' },
								{ value: 'medium', label: 'medium (Studio quality, ~1.5 GB)' },
								{ value: 'large-v3', label: 'large-v3 (Maximum accuracy, ~3.0 GB)' },
							]"
							class="mt-2"
							@update:model-value="emit('updateConfiguration', { ...configuration, lyricsSyncModel: $event as AiLyricsSyncModel })"
						/>
					</label>

					<label class="block">
						<span class="text-sm font-medium">Compute precision</span>
						<span class="mt-1 block text-xs text-flixer-muted">Auto selects float16 on CUDA GPUs and int8 on CPU.</span>
						<UiSelect
							:model-value="configuration.lyricsSyncComputeType ?? 'auto'"
							:disabled="saving || !status || aiGpuLocked"
							:options="[
								{ value: 'auto', label: 'Auto (float16 GPU / int8 CPU)' },
								{ value: 'float16', label: 'float16 (CUDA GPU)' },
								{ value: 'int8', label: 'int8 (Low memory / CPU)' },
							]"
							class="mt-2"
							@update:model-value="emit('updateConfiguration', { ...configuration, lyricsSyncComputeType: $event as AiLyricsSyncComputeType })"
						/>
					</label>

					<label class="block">
						<span class="text-sm font-medium">Idle unload timeout</span>
						<span class="mt-1 block text-xs text-flixer-muted">Seconds of inactivity before unloading Whisper from memory (0 = keep loaded).</span>
						<div class="mt-2 flex items-center gap-2">
							<input
								v-model="idleUnloadInput"
								type="number"
								min="0"
								max="86400"
								step="30"
								:disabled="saving || !status || aiGpuLocked"
								class="w-24 rounded border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-50"
							/>
							<span class="text-sm text-flixer-muted">s</span>
							<UiButton variant="outline" size="xs" :disabled="saving || !status || aiGpuLocked" @click="saveIdleUnload">{{ t("common.save") }}</UiButton>
						</div>
					</label>
				</div>
			</div>
		</div>
	</AdminSection>
</template>
