<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { AiAdminConfiguration, AiAdminStatus, AiGpuStatus } from "../../../api/admin";
import AdminSection from "../AdminSection.vue";
import AdminToggle from "../AdminToggle.vue";
import UiButton from "../../ui/UiButton.vue";
import UiSelect from "../../ui/UiSelect.vue";

const props = defineProps<{
	status: AiAdminStatus | null;
	gpuStatus: AiGpuStatus | null;
	configuration: AiAdminConfiguration;
	loading: boolean;
	saving: boolean;
	startingGpuInstall: boolean;
	loadError: string;
	configurationOutOfSync: boolean;
	aiGpuLocked: boolean;
}>();

const emit = defineEmits<{
	updateConfiguration: [next: AiAdminConfiguration];
	startGpuInstall: [];
	notifyError: [message: string];
}>();

const { t } = useI18n();
const cpuThreadsInput = ref(String(props.configuration.cpuThreads ?? 0));

watch(
	() => props.configuration.cpuThreads,
	(value) => {
		cpuThreadsInput.value = String(value ?? 0);
	},
);

const gpuDeviceOptions = computed(() => {
	const base = [{ value: "auto", label: t("admin.ai.gpuDeviceAuto") }];
	for (const gpu of props.gpuStatus?.gpus ?? []) {
		const mem = typeof gpu.memoryMb === "number" ? ` (${gpu.memoryMb} MB)` : "";
		base.push({ value: String(gpu.index), label: `GPU ${gpu.index}: ${gpu.name}${mem}` });
	}
	return base;
});

function formatMemory(bytes: number | undefined): string {
	return typeof bytes === "number" && Number.isFinite(bytes) ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : "—";
}

function saveCpuThreads() {
	const parsed = Number.parseInt(cpuThreadsInput.value, 10);
	if (!Number.isInteger(parsed) || parsed < 0 || parsed > 512) {
		emit("notifyError", t("admin.ai.cpuThreadsError"));
		return;
	}
	emit("updateConfiguration", { ...props.configuration, cpuThreads: parsed });
}
</script>

<template>
	<AdminSection :title="t('admin.ai.title')" :description="t('admin.ai.description')" icon="lucide:sparkles">
		<template #actions>
			<UiButton
				v-if="status?.available && configurationOutOfSync"
				variant="outline"
				size="xs"
				:disabled="saving || aiGpuLocked"
				class="border-amber-400/30 text-amber-100 hover:bg-amber-400/10"
				@click="emit('updateConfiguration', configuration)"
			>
				{{ t("admin.ai.applySettings") }}
			</UiButton>
		</template>

		<div v-if="loading && !status" class="grid animate-pulse gap-3">
			<div class="h-16 rounded-xl bg-white/5" />
			<div class="h-24 rounded-xl bg-white/5" />
			<div class="h-32 rounded-xl bg-white/5" />
		</div>

		<div v-else class="space-y-4">
			<p v-if="loadError" role="alert" class="rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{{ loadError }}</p>
			<p v-if="configurationOutOfSync" class="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-100">{{ t("admin.ai.outOfSync") }}</p>

			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.serviceConnection") }}</span>
					<span class="mt-1 block text-sm font-semibold" :class="status?.available ? 'text-emerald-300' : 'text-amber-300'">
						{{ status?.available ? t("admin.ai.connected") : t("admin.ai.disconnected") }}
					</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.computeMode") }}</span>
					<span class="mt-1 block text-sm font-semibold uppercase">{{ status?.service?.gpu?.computeMode ?? configuration.computeMode ?? "auto" }}</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.cudaVersion") }}</span>
					<span class="mt-1 block text-sm font-semibold">{{ gpuStatus?.installedCudaVersion ?? (gpuStatus?.gpuDetected ? "Not installed" : "CPU") }}</span>
				</div>
				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.availableMemory") }}</span>
					<span class="mt-1 block text-sm font-semibold">{{ formatMemory(status?.service?.availableMemoryBytes) }}</span>
				</div>
			</div>

			<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4">
				<AdminToggle
					:model-value="configuration.enabled"
					:label="t('admin.ai.enabled')"
					:description="t('admin.ai.enabledHint')"
					:disabled="saving || !status || (aiGpuLocked && !configuration.enabled)"
					@update:model-value="emit('updateConfiguration', { ...configuration, enabled: $event })"
				/>
			</div>

			<div
				v-if="gpuStatus?.gpuDetected && configuration.computeMode !== 'cpu'"
				class="rounded-xl border p-4"
				:class="aiGpuLocked ? 'border-amber-400/30 bg-amber-400/10' : 'border-emerald-400/30 bg-emerald-400/10'"
			>
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div>
						<p class="text-sm font-semibold text-white">NVIDIA GPU Acceleration</p>
						<p class="mt-0.5 text-xs text-flixer-muted">
							<template v-if="gpuStatus.status === 'installing'">{{ gpuStatus.stage || "Installing GPU libraries…" }} ({{ gpuStatus.progress }}%)</template>
							<template v-else-if="gpuStatus.status === 'ready'">
								GPU runtime libraries are installed ({{ gpuStatus.installedCudaVersion ?? "CUDA" }}){{ gpuStatus.requiresRestart ? " — restart flixer-ai to activate" : "" }}.
							</template>
							<template v-else-if="gpuStatus.status === 'failed'">Installation failed: {{ gpuStatus.error || "Unknown error" }}</template>
							<template v-else>An NVIDIA GPU was detected. AI features are disabled until you install the CUDA runtime libraries.</template>
						</p>
					</div>
					<UiButton
						variant="primary"
						size="xs"
						:disabled="startingGpuInstall || gpuStatus.status === 'installing'"
						@click="emit('startGpuInstall')"
					>
						{{ gpuStatus.status === "installing" ? `Installing (${gpuStatus.progress}%)` : gpuStatus.status === "ready" ? "Reinstall GPU Libraries" : "Install GPU Libraries" }}
					</UiButton>
				</div>
				<div
					v-if="gpuStatus.status === 'installing'"
					class="mt-3 h-2 w-full overflow-hidden rounded-full bg-black/40"
					role="progressbar"
					:aria-valuenow="gpuStatus.progress"
					aria-valuemin="0"
					aria-valuemax="100"
				>
					<div class="h-full bg-flixer-accent transition-all duration-300" :style="{ width: `${gpuStatus.progress}%` }" />
				</div>
			</div>

			<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 space-y-4">
				<div>
					<h3 class="text-sm font-semibold text-white">Hardware &amp; Compute Allocation</h3>
					<p class="mt-0.5 text-xs text-flixer-muted">Select GPU/CPU execution mode, target CUDA runtime, and thread limits.</p>
				</div>
				<div class="grid gap-4 sm:grid-cols-2">
					<label class="block">
						<span class="text-sm font-medium">{{ t("admin.ai.computeMode") }}</span>
						<span class="mt-1 block text-xs text-flixer-muted">{{ t("admin.ai.computeModeHint") }}</span>
						<UiSelect
							:model-value="configuration.computeMode ?? 'auto'"
							:disabled="saving || !status"
							:options="[
								{ value: 'auto', label: t('admin.ai.computeModes.auto') },
								{ value: 'gpu', label: t('admin.ai.computeModes.gpu') },
								{ value: 'cpu', label: t('admin.ai.computeModes.cpu') },
							]"
							class="mt-2"
							@update:model-value="emit('updateConfiguration', { ...configuration, computeMode: $event as 'auto' | 'gpu' | 'cpu' })"
						/>
					</label>

					<label v-if="gpuStatus?.gpuDetected && configuration.computeMode !== 'cpu'" class="block">
						<span class="text-sm font-medium">{{ t("admin.ai.gpuDevice") }}</span>
						<span class="mt-1 block text-xs text-flixer-muted">{{ t("admin.ai.gpuDeviceHint") }}</span>
						<UiSelect
							:model-value="configuration.gpuDeviceIndex === null || configuration.gpuDeviceIndex === undefined ? 'auto' : String(configuration.gpuDeviceIndex)"
							:disabled="saving || !status"
							:options="gpuDeviceOptions"
							class="mt-2"
							@update:model-value="emit('updateConfiguration', { ...configuration, gpuDeviceIndex: $event === 'auto' ? null : Number.parseInt($event, 10) })"
						/>
					</label>

					<label v-if="gpuStatus?.gpuDetected && configuration.computeMode !== 'cpu'" class="block">
						<span class="text-sm font-medium">{{ t("admin.ai.cudaVersion") }}</span>
						<span class="mt-1 block text-xs text-flixer-muted">
							{{ t("admin.ai.cudaVersionHint", { driver: gpuStatus.driverCudaVersion ?? "—", installed: gpuStatus.installedCudaVersion ?? "—" }) }}
						</span>
						<UiSelect
							:model-value="configuration.cudaVersion ?? 'auto'"
							:disabled="saving || !status || gpuStatus?.status === 'installing'"
							:options="[
								{ value: 'auto', label: t('admin.ai.cudaVersions.auto') },
								{ value: 'cu128', label: 'CUDA 12.8 (cu128)' },
								{ value: 'cu126', label: 'CUDA 12.6 (cu126)' },
								{ value: 'cu124', label: 'CUDA 12.4 (cu124)' },
								{ value: 'cu121', label: 'CUDA 12.1 (cu121)' },
								{ value: 'latest', label: t('admin.ai.cudaVersions.latest') },
							]"
							class="mt-2"
							@update:model-value="emit('updateConfiguration', { ...configuration, cudaVersion: $event as any })"
						/>
					</label>

					<label class="block">
						<span class="text-sm font-medium">{{ t("admin.ai.cpuThreads") }}</span>
						<span class="mt-1 block text-xs text-flixer-muted">{{ t("admin.ai.cpuThreadsHint", { cores: gpuStatus?.cpuCores ?? "—" }) }}</span>
						<div class="mt-2 flex items-center gap-2">
							<input
								v-model="cpuThreadsInput"
								type="number"
								min="0"
								max="512"
								step="1"
								:disabled="saving || !status"
								class="w-24 rounded border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-50"
							/>
							<span class="text-xs text-flixer-muted">{{ cpuThreadsInput === "0" ? t("admin.ai.cpuThreadsAuto") : t("admin.ai.threads") }}</span>
							<UiButton variant="outline" size="xs" :disabled="saving || !status" @click="saveCpuThreads">{{ t("common.save") }}</UiButton>
						</div>
					</label>
				</div>
			</div>
		</div>
	</AdminSection>
</template>
