<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { AiAdminConfiguration, AiAdminStatus, AiKaraokeStemFormat } from "../../../api/admin";
import AdminSection from "../AdminSection.vue";
import AdminToggle from "../AdminToggle.vue";
import UiButton from "../../ui/UiButton.vue";
import UiSelect from "../../ui/UiSelect.vue";

const props = defineProps<{
	status: AiAdminStatus | null;
	configuration: AiAdminConfiguration;
	saving: boolean;
	clearingKaraoke: boolean;
	downloadingTarget: string | null;
	aiGpuLocked: boolean;
}>();

const emit = defineEmits<{
	updateConfiguration: [next: AiAdminConfiguration];
	clearKaraokeCache: [];
	downloadModel: [target: "karaoke"];
	notifyError: [message: string];
}>();

const { t } = useI18n();
const cacheMaxGbInput = ref(String(props.configuration.karaokeCacheMaxGb ?? 10));
const idleUnloadInput = ref(String(props.configuration.karaokeIdleUnloadSeconds ?? 0));

watch(
	() => props.configuration.karaokeCacheMaxGb,
	(value) => {
		cacheMaxGbInput.value = String(value ?? 10);
	},
);

watch(
	() => props.configuration.karaokeIdleUnloadSeconds,
	(value) => {
		idleUnloadInput.value = String(value ?? 0);
	},
);

function formatCacheSize(bytes: number | undefined): string {
	if (typeof bytes !== "number" || !Number.isFinite(bytes)) return "—";
	if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
	return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

function saveCacheMaxGb() {
	const parsed = Number.parseFloat(cacheMaxGbInput.value);
	if (!Number.isFinite(parsed) || parsed < 1 || parsed > 500) {
		emit("notifyError", t("admin.ai.karaokeCacheLimitError"));
		return;
	}
	emit("updateConfiguration", { ...props.configuration, karaokeCacheMaxGb: parsed });
}

function saveIdleUnload() {
	const parsed = Number.parseInt(idleUnloadInput.value, 10);
	if (!Number.isInteger(parsed) || parsed < 0 || parsed > 86400) {
		emit("notifyError", "Idle unload timeout must be between 0 and 86400 seconds.");
		return;
	}
	emit("updateConfiguration", { ...props.configuration, karaokeIdleUnloadSeconds: parsed });
}
</script>

<template>
	<AdminSection :title="t('admin.ai.karaokeTitle')" :description="t('admin.ai.karaokeDescription')" icon="lucide:mic">
		<template #actions>
			<UiButton
				v-if="status?.service?.karaoke?.enabled"
				variant="outline"
				size="xs"
				:disabled="downloadingTarget !== null || aiGpuLocked"
				@click="emit('downloadModel', 'karaoke')"
			>
				{{ downloadingTarget === "karaoke" ? "Loading…" : status?.service?.karaoke?.modelLoaded ? "Reload model" : "Load model" }}
			</UiButton>
		</template>

		<div class="space-y-4">
			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">Model status</span>
					<span class="mt-1 block text-sm font-semibold">
						{{ !status?.service?.karaoke?.enabled ? "Disabled" : status?.service?.karaoke?.modelLoaded ? "Loaded" : "Idle (on-demand)" }}
					</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">Stem format</span>
					<span class="mt-1 block text-sm font-semibold uppercase">{{ status?.service?.karaoke?.stemFormat ?? configuration.karaokeStemFormat ?? "opus" }}</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">Stem cache</span>
					<span class="mt-1 block text-sm font-semibold">
						{{ status?.service?.karaoke?.cachedTracks ?? 0 }} tracks ({{ formatCacheSize(status?.service?.karaoke?.cacheBytes) }})
					</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">Active jobs</span>
					<span class="mt-1 block text-sm font-semibold">{{ status?.service?.karaoke?.activeJobs ?? 0 }}</span>
				</div>
			</div>

			<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4">
				<AdminToggle
					:model-value="configuration.karaokeEnabled ?? true"
					:label="t('admin.ai.karaokeEnabled')"
					:description="t('admin.ai.karaokeEnabledHint')"
					:disabled="saving || !status || aiGpuLocked"
					@update:model-value="emit('updateConfiguration', { ...configuration, karaokeEnabled: $event })"
				/>
			</div>

			<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 space-y-4">
				<div>
					<h3 class="text-sm font-semibold text-white">Separation Model &amp; Output</h3>
					<p class="mt-0.5 text-xs text-flixer-muted">Select separation quality, encoded stem format, and storage limits.</p>
				</div>
				<div class="grid gap-4 sm:grid-cols-2">
					<label class="block">
						<span class="text-sm font-medium">{{ t("admin.ai.karaokeModel") }}</span>
						<span class="mt-1 block text-xs text-flixer-muted">{{ t("admin.ai.karaokeModelHint") }}</span>
						<UiSelect
							:model-value="configuration.karaokeModel ?? 'UVR-MDX-NET-Inst_HQ_3.onnx'"
							:disabled="saving || !status || aiGpuLocked"
							:options="[
								{ value: 'UVR-MDX-NET-Inst_HQ_3.onnx', label: 'UVR-MDX-NET Inst HQ 3 (Fast ONNX)' },
								{ value: 'model_bs_roformer_ep_317_sdr_12.9755.ckpt', label: 'BS-Roformer SDR 12.97 (High Quality)' },
								{ value: 'model_mel_band_roformer_ep_3005_sdr_11.4360.ckpt', label: 'MelBand Roformer (Vocal Focus)' },
							]"
							class="mt-2"
							@update:model-value="emit('updateConfiguration', { ...configuration, karaokeModel: $event })"
						/>
					</label>

					<label class="block">
						<span class="text-sm font-medium">Encoded stem format</span>
						<span class="mt-1 block text-xs text-flixer-muted">Audio codec used when caching separated vocal &amp; instrumental stems.</span>
						<UiSelect
							:model-value="configuration.karaokeStemFormat ?? 'opus'"
							:disabled="saving || !status || aiGpuLocked"
							:options="[
								{ value: 'opus', label: 'Opus (192 kbps, smallest)' },
								{ value: 'm4a', label: 'AAC / M4A (192 kbps)' },
								{ value: 'mp3', label: 'MP3 (256 kbps)' },
							]"
							class="mt-2"
							@update:model-value="emit('updateConfiguration', { ...configuration, karaokeStemFormat: $event as AiKaraokeStemFormat })"
						/>
					</label>

					<label class="block">
						<span class="text-sm font-medium">{{ t("admin.ai.karaokeCacheLimit") }}</span>
						<span class="mt-1 block text-xs text-flixer-muted">{{ t("admin.ai.karaokeCacheLimitHint") }}</span>
						<div class="mt-2 flex flex-wrap items-center gap-2">
							<input
								v-model="cacheMaxGbInput"
								type="number"
								min="1"
								max="500"
								step="1"
								:disabled="saving || !status || aiGpuLocked"
								class="w-24 rounded border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-50"
							/>
							<span class="text-sm text-flixer-muted">GB</span>
							<UiButton variant="outline" size="xs" :disabled="saving || !status || aiGpuLocked" @click="saveCacheMaxGb">{{ t("common.save") }}</UiButton>
							<UiButton variant="outline" size="xs" :disabled="clearingKaraoke || !status?.available" @click="emit('clearKaraokeCache')">
								{{ clearingKaraoke ? t("admin.ai.karaokeClearing") : t("admin.ai.karaokeClear") }}
							</UiButton>
						</div>
					</label>

					<label class="block">
						<span class="text-sm font-medium">Idle unload timeout</span>
						<span class="mt-1 block text-xs text-flixer-muted">Seconds of inactivity before unloading the separator (0 = keep loaded).</span>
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
