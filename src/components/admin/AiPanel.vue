<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { clearAiKaraokeCache, forceRefreshAiRecommendations, getAccessToken, getAiAdminStatus, getAiRecommendationCaches, installAiGpuLibs, retryAiModel, saveAiAdminConfiguration, type AiActivityEvent, type AiAdminConfiguration, type AiAdminStatus, type AiGpuStatus, type AiRecommendationCacheUser } from "../../api";
import { notify } from "../../composables/notify";
import { describeRequestError } from "../../composables/useProfile";
import { catchError } from "../../utils/catchError";
import AdminSection from "./AdminSection.vue";
import AdminToggle from "./AdminToggle.vue";
import { Input } from "@ui-sdk/vue/input";
import UiButton from "../ui/UiButton.vue";
import UiSelect from "../ui/UiSelect.vue";

const { t } = useI18n();
const configuration = ref<AiAdminConfiguration>({
	enabled: false,
	profile: "auto",
	allowDownloads: true,
	cacheRefreshIntervalMinutes: 10,
	karaokeEnabled: true,
	karaokeModel: "UVR-MDX-NET-Inst_HQ_3.onnx",
	karaokeCacheMaxGb: 10,
});
const clearingKaraoke = ref(false);
const status = ref<AiAdminStatus | null>(null);
const gpuStatus = ref<AiGpuStatus | null>(null);
const startingGpuInstall = ref(false);
let gpuSocket: WebSocket | null = null;
const recommendationUsers = ref<AiRecommendationCacheUser[]>([]);
const selectedRecommendationUserId = ref("");
const loading = ref(true);
const saving = ref(false);
const retrying = ref(false);
const loadingRecommendations = ref(false);
const forcingRefresh = ref(false);
const loadError = ref("");
let refreshTimer: ReturnType<typeof setInterval> | undefined;
let refreshing = false;
let hasLoaded = false;

const activity = computed(() => (status.value?.events ?? []).slice(-60).reverse());
const selectedRecommendationUser = computed(() => recommendationUsers.value.find((user) => user.userId === selectedRecommendationUserId.value) ?? null);
const aiGpuLocked = computed(() => Boolean(gpuStatus.value?.gpuDetected && !gpuStatus.value.installed));
const configurationOutOfSync = computed(() => {
	const service = status.value?.service;
	return Boolean(service && (service.enabled !== configuration.value.enabled || service.requestedProfile !== configuration.value.profile || service.allowDownloads !== configuration.value.allowDownloads || service.recommendationCache?.refreshIntervalMinutes !== configuration.value.cacheRefreshIntervalMinutes));
});
const serviceState = computed(() => {
	if (!status.value?.available) return t("admin.ai.unavailable");
	if (!status.value.service?.enabled) return t("admin.ai.disabled");
	if (status.value.service?.loadingProfile) return t("admin.ai.loadingModel", { profile: status.value.service.loadingProfile });
	if (status.value.service?.activeProfile === "classic") return t("admin.ai.classicActive");
	if (status.value.service?.modelReady) return t("admin.ai.ready");
	return t("admin.ai.fallback");
});

onMounted(() => {
	void refresh();
	void loadRecommendationCaches();
	refreshTimer = setInterval(() => void refresh(), 3000);
});

onBeforeUnmount(() => {
	if (refreshTimer) clearInterval(refreshTimer);
	gpuSocket?.close();
	gpuSocket = null;
});

function connectGpuSocket() {
	if (gpuSocket || typeof window === "undefined") return;
	const token = getAccessToken();
	if (!token) return;
	const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
	const ws = new WebSocket(`${proto}//${window.location.host}/api/admin/ai/gpu/live`);
	gpuSocket = ws;
	ws.addEventListener("open", () => {
		ws.send(JSON.stringify({ type: "auth", token }));
	});
	ws.addEventListener("message", (event) => {
		try {
			const msg = JSON.parse(String(event.data)) as Partial<AiGpuStatus> & { type?: string };
			if (msg.type === "status" && typeof msg.status === "string") {
				gpuStatus.value = {
					gpuDetected: Boolean(msg.gpuDetected),
					installed: Boolean(msg.installed),
					aiAllowed: Boolean(msg.aiAllowed),
					status: msg.status,
					progress: typeof msg.progress === "number" ? msg.progress : 0,
					stage: typeof msg.stage === "string" ? msg.stage : "",
					error: typeof msg.error === "string" ? msg.error : null,
					requiresRestart: Boolean(msg.requiresRestart),
				};
				if (msg.status === "ready" || msg.status === "failed") {
					void refresh();
				}
			}
		} catch {
			// Ignore malformed frames.
		}
	});
	ws.addEventListener("close", () => {
		if (gpuSocket === ws) gpuSocket = null;
	});
}

async function startGpuInstall() {
	startingGpuInstall.value = true;
	connectGpuSocket();
	try {
		const [error, result] = await catchError(installAiGpuLibs());
		if (error) {
			notify.error(describeRequestError(error, "Could not start GPU library installation."));
			return;
		}
		gpuStatus.value = result;
	} finally {
		startingGpuInstall.value = false;
	}
}

async function refresh() {
	if (refreshing) return;
	refreshing = true;
	try {
		const [error, result] = await catchError(getAiAdminStatus());
		if (error) {
			loadError.value = describeRequestError(error, t("admin.ai.loadError"));
			if (!hasLoaded) notify.error(loadError.value);
			return;
		}
		status.value = result;
		if (result.service?.gpu) {
			gpuStatus.value = result.service.gpu;
			if (result.service.gpu.status === "installing") {
				connectGpuSocket();
			}
		}
		configuration.value = result.configuration;
		loadError.value = "";
		hasLoaded = true;
	} finally {
		loading.value = false;
		refreshing = false;
	}
}

async function updateConfiguration(next: AiAdminConfiguration) {
	const previous = configuration.value;
	configuration.value = next;
	saving.value = true;
	try {
		const [error, result] = await catchError(saveAiAdminConfiguration(next));
		if (error) {
			configuration.value = previous;
			notify.error(describeRequestError(error, t("admin.ai.saveError")));
			return;
		}
		configuration.value = result.configuration;
		if (!result.applied) {
			notify.info(t("admin.ai.savedOffline"));
			await refresh();
			return;
		}
		notify.success(t("admin.ai.saved"));
		await refresh();
	} finally {
		saving.value = false;
	}
}

async function setEnabled(enabled: boolean) {
	await updateConfiguration({ ...configuration.value, enabled });
}

async function setProfile(value: string) {
	const profile = value as AiAdminConfiguration["profile"];
	await updateConfiguration({ ...configuration.value, profile });
}

async function setDownloads(allowDownloads: boolean) {
	await updateConfiguration({ ...configuration.value, allowDownloads });
}

async function setCacheRefreshInterval(event: Event) {
	const interval = Number((event.target as HTMLInputElement).value);
	if (!Number.isInteger(interval) || interval < 1 || interval > 1440) {
		notify.error(t("admin.ai.cacheRefreshIntervalError"));
		return;
	}
	await updateConfiguration({ ...configuration.value, cacheRefreshIntervalMinutes: interval });
}

async function setKaraokeEnabled(karaokeEnabled: boolean) {
	await updateConfiguration({ ...configuration.value, karaokeEnabled });
}

async function setKaraokeModel(karaokeModel: string) {
	await updateConfiguration({ ...configuration.value, karaokeModel });
}

async function setKaraokeCacheMaxGb(event: Event) {
	const gb = Number((event.target as HTMLInputElement).value);
	if (!Number.isFinite(gb) || gb < 1 || gb > 500) {
		notify.error(t("admin.ai.karaokeCacheLimitError"));
		return;
	}
	await updateConfiguration({ ...configuration.value, karaokeCacheMaxGb: gb });
}

async function handleClearKaraokeCache() {
	clearingKaraoke.value = true;
	try {
		const [error, result] = await catchError(clearAiKaraokeCache());
		if (error) notify.error(describeRequestError(error, t("admin.ai.karaokeClearError")));
		else {
			notify.success(t("admin.ai.karaokeCleared", { count: result.removedTracks }));
			await refresh();
		}
	} finally {
		clearingKaraoke.value = false;
	}
}

async function retryModel() {
	retrying.value = true;
	try {
		const [error] = await catchError(retryAiModel());
		if (error) notify.error(describeRequestError(error, t("admin.ai.retryError")));
		else {
			notify.success(t("admin.ai.retryStarted"));
			await refresh();
		}
	} finally {
		retrying.value = false;
	}
}

async function loadRecommendationCaches() {
	loadingRecommendations.value = true;
	try {
		const [error, result] = await catchError(getAiRecommendationCaches());
		if (error) {
			notify.error(describeRequestError(error, t("admin.ai.recommendationsLoadError")));
			return;
		}
		recommendationUsers.value = result;
		if (!result.some((user) => user.userId === selectedRecommendationUserId.value)) {
			selectedRecommendationUserId.value = result[0]?.userId ?? "";
		}
	} finally {
		loadingRecommendations.value = false;
	}
}

async function forceRefreshRecommendations() {
	const user = selectedRecommendationUser.value;
	if (!user) return;
	forcingRefresh.value = true;
	try {
		const [error] = await catchError(forceRefreshAiRecommendations(user.userId));
		if (error) {
			notify.error(describeRequestError(error, t("admin.ai.forceRefreshError")));
			return;
		}
		notify.success(t("admin.ai.forceRefreshSuccess", { user: user.displayName }));
		await loadRecommendationCaches();
	} finally {
		forcingRefresh.value = false;
	}
}

function eventColor(event: AiActivityEvent): string {
	if (event.level === "error" || event.level === "critical") return "text-red-300";
	if (event.level === "warning") return "text-amber-300";
	return "text-flixer-text/80";
}

function formatTime(value: string): string {
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString();
}

function formatMemory(bytes: number | undefined): string {
	return typeof bytes === "number" && Number.isFinite(bytes) ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : "—";
}
</script>

<template>
	<div class="space-y-4">
		<AdminSection :title="t('admin.ai.title')" :description="t('admin.ai.description')" icon="lucide:sparkles">
			<template #actions>
				<UiButton v-if="status?.available && configurationOutOfSync" variant="outline" size="xs" :disabled="saving || aiGpuLocked" class="border-amber-400/30 text-amber-100 hover:bg-amber-400/10" @click="updateConfiguration(configuration)">{{ t("admin.ai.applySettings") }}</UiButton>
			</template>
			<div v-if="loading && !status" class="grid animate-pulse gap-3">
				<div class="h-14 rounded bg-white/5" />
				<div class="h-14 rounded bg-white/5" />
				<div class="h-14 rounded bg-white/5" />
			</div>
			<div v-else class="space-y-4">
				<p v-if="loadError" role="alert" class="rounded border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{{ loadError }}</p>
				<div v-if="gpuStatus?.gpuDetected" class="rounded-lg border p-4" :class="aiGpuLocked ? 'border-amber-400/30 bg-amber-400/10' : 'border-emerald-400/30 bg-emerald-400/10'">
					<div class="flex flex-wrap items-center justify-between gap-3">
						<div>
							<p class="text-sm font-semibold text-white">NVIDIA GPU Acceleration</p>
							<p class="mt-0.5 text-xs text-flixer-muted">
								<template v-if="gpuStatus.status === 'installing'">{{ gpuStatus.stage || 'Installing GPU libraries…' }} ({{ gpuStatus.progress }}%)</template>
								<template v-else-if="gpuStatus.status === 'ready'">GPU runtime libraries are installed{{ gpuStatus.requiresRestart ? ' (restart flixer-ai to activate)' : '' }}.</template>
								<template v-else-if="gpuStatus.status === 'failed'">Installation failed: {{ gpuStatus.error || 'Unknown error' }}</template>
								<template v-else>An NVIDIA GPU was detected. AI features are disabled until you install the CUDA runtime libraries.</template>
							</p>
						</div>
						<UiButton v-if="gpuStatus.status !== 'ready'" variant="primary" size="xs" :disabled="startingGpuInstall || gpuStatus.status === 'installing'" @click="startGpuInstall">
							{{ gpuStatus.status === 'installing' ? `Installing (${gpuStatus.progress}%)` : 'Install GPU Libraries' }}
						</UiButton>
					</div>
					<div v-if="gpuStatus.status === 'installing'" class="mt-3 h-2 w-full overflow-hidden rounded-full bg-black/40" role="progressbar" :aria-valuenow="gpuStatus.progress" aria-valuemin="0" aria-valuemax="100">
						<div class="h-full bg-flixer-accent transition-all duration-300" :style="{ width: `${gpuStatus.progress}%` }" />
					</div>
				</div>
				<p v-if="configurationOutOfSync" class="rounded border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-100">{{ t("admin.ai.outOfSync") }}</p>
				<AdminToggle :model-value="configuration.enabled" :label="t('admin.ai.enabled')" :description="t('admin.ai.enabledHint')" :disabled="saving || !status || aiGpuLocked" @update:model-value="setEnabled" />
				<div class="grid gap-4 border-t border-flixer-border/50 pt-4 sm:grid-cols-2">
					<label class="block">
						<span class="text-sm font-medium">{{ t("admin.ai.profile") }}</span>
						<span class="mt-1 block text-xs text-flixer-muted">{{ t("admin.ai.profileHint") }}</span>
						<UiSelect
							:model-value="configuration.profile"
							:disabled="saving || !status || aiGpuLocked"
							:options="[
								{ value: 'auto', label: t('admin.ai.profiles.auto') },
								{ value: 'classic', label: t('admin.ai.profiles.classic') },
								{ value: 'micro', label: t('admin.ai.profiles.micro') },
								{ value: 'mini', label: t('admin.ai.profiles.mini') },
							]"
							class="mt-2"
							@update:model-value="setProfile"
						/>
					</label>
					<div class="flex items-center rounded border border-flixer-border/50 px-3">
						<AdminToggle :model-value="configuration.allowDownloads" :label="t('admin.ai.downloads')" :description="t('admin.ai.downloadsHint')" :disabled="saving || !status || aiGpuLocked" @update:model-value="setDownloads" />
					</div>
					<label class="block">
						<span class="text-sm font-medium">{{ t("admin.ai.cacheRefreshInterval") }}</span>
						<span class="mt-1 block text-xs text-flixer-muted">{{ t("admin.ai.cacheRefreshIntervalHint") }}</span>
						<div class="mt-2 flex items-center gap-2">
							<Input :model-value="String(configuration.cacheRefreshIntervalMinutes)" type="number" min="1" max="1440" step="1" :disabled="saving || !status || aiGpuLocked" class="w-24 rounded border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-50" @change="setCacheRefreshInterval" />
							<span class="text-sm text-flixer-muted">{{ t("admin.ai.minutes") }}</span>
						</div>
					</label>
					<div class="flex items-center rounded border border-flixer-border/50 px-3">
						<AdminToggle :model-value="configuration.karaokeEnabled ?? true" :label="t('admin.ai.karaokeEnabled')" :description="t('admin.ai.karaokeEnabledHint')" :disabled="saving || !status || aiGpuLocked" @update:model-value="setKaraokeEnabled" />
					</div>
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
							@update:model-value="setKaraokeModel"
						/>
					</label>
					<label class="block">
						<span class="text-sm font-medium">{{ t("admin.ai.karaokeCacheLimit") }}</span>
						<span class="mt-1 block text-xs text-flixer-muted">{{ t("admin.ai.karaokeCacheLimitHint") }}</span>
						<div class="mt-2 flex items-center gap-2">
							<Input :model-value="String(configuration.karaokeCacheMaxGb ?? 10)" type="number" min="1" max="500" step="1" :disabled="saving || !status || aiGpuLocked" class="w-24 rounded border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-50" @change="setKaraokeCacheMaxGb" />
							<span class="text-sm text-flixer-muted">GB</span>
							<UiButton variant="outline" size="xs" :disabled="clearingKaraoke || !status?.available || aiGpuLocked" @click="handleClearKaraokeCache">
								{{ clearingKaraoke ? t("admin.ai.karaokeClearing") : t("admin.ai.karaokeClear") }}
							</UiButton>
						</div>
					</label>
				</div>
			</div>
		</AdminSection>

		<AdminSection :title="t('admin.ai.serviceTitle')" :description="t('admin.ai.serviceDescription')" icon="lucide:cpu">
			<template #actions>
				<span class="rounded-full border px-2.5 py-1 text-xs font-medium" :class="status?.available ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'">{{ status?.available ? t("admin.ai.connected") : t("admin.ai.disconnected") }}</span>
				<UiButton variant="outline" size="xs" :disabled="!status?.available || !configuration.enabled || retrying || saving || aiGpuLocked" @click="retryModel">{{ retrying ? t("admin.ai.retrying") : t("admin.ai.retry") }}</UiButton>
			</template>
			<div v-if="!status?.available" class="rounded border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-flixer-muted">
				{{ status?.error ?? t("admin.ai.notConnected") }}
			</div>
			<div v-else class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				<div class="rounded border border-flixer-border/50 bg-flixer-background/30 p-3">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.state") }}</span>
					<span class="mt-1 block text-sm font-medium">{{ serviceState }}</span>
				</div>
				<div class="rounded border border-flixer-border/50 bg-flixer-background/30 p-3">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.activeProfile") }}</span>
					<span class="mt-1 block text-sm font-medium">{{ status.service?.activeProfile ?? "—" }}</span>
				</div>
				<div class="rounded border border-flixer-border/50 bg-flixer-background/30 p-3">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.downloadState") }}</span>
					<span class="mt-1 block text-sm font-medium">{{ status.service?.downloadState ?? "—" }}</span>
				</div>
				<div class="rounded border border-flixer-border/50 bg-flixer-background/30 p-3">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.availableMemory") }}</span>
					<span class="mt-1 block text-sm font-medium">{{ formatMemory(status.service?.availableMemoryBytes) }}</span>
				</div>
				<div class="rounded border border-flixer-border/50 bg-flixer-background/30 p-3">
					<span class="block text-xs text-flixer-muted">{{ t("admin.ai.cachedUsers") }}</span>
					<span class="mt-1 block text-sm font-medium">{{ status.service?.recommendationCache?.entries ?? 0 }}</span>
				</div>
			</div>
			<p v-if="status?.service?.fallbackReason" class="mt-3 rounded border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-100">{{ status.service.fallbackReason }}</p>
		</AdminSection>

		<AdminSection :title="t('admin.ai.userRecommendationsTitle')" :description="t('admin.ai.userRecommendationsDescription')" icon="lucide:users">
			<template #actions>
				<UiButton variant="outline" size="xs" :disabled="loadingRecommendations || forcingRefresh" @click="loadRecommendationCaches">{{ t("admin.ai.refreshList") }}</UiButton>
				<UiButton variant="primary" size="xs" :disabled="!selectedRecommendationUser || !configuration.enabled || forcingRefresh || loadingRecommendations || aiGpuLocked" @click="forceRefreshRecommendations">{{ forcingRefresh ? t("admin.ai.forceRefreshing") : t("admin.ai.forceRefresh") }}</UiButton>
			</template>
			<div class="grid gap-4 md:grid-cols-[minmax(12rem,0.7fr)_minmax(0,1.3fr)]">
				<label class="block">
					<span class="text-sm font-medium">{{ t("admin.ai.selectUser") }}</span>
					<UiSelect
						v-model="selectedRecommendationUserId"
						:disabled="loadingRecommendations || !recommendationUsers.length"
						:options="recommendationUsers.map((user) => ({ value: user.userId, label: `${user.displayName} (${user.username})` }))"
						class="mt-2"
					/>
				</label>
				<div v-if="loadingRecommendations && !recommendationUsers.length" class="animate-pulse space-y-2">
					<div class="h-10 rounded bg-white/5" />
					<div class="h-10 rounded bg-white/5" />
				</div>
				<p v-else-if="!selectedRecommendationUser" class="self-end text-sm text-flixer-muted">{{ t("admin.ai.noRecommendationUsers") }}</p>
				<div v-else>
					<p class="mb-3 text-xs text-flixer-muted">
						{{ t("admin.ai.lastRecommendationRefresh") }}:
						<time v-if="selectedRecommendationUser.lastRefreshAt" :datetime="selectedRecommendationUser.lastRefreshAt">{{ formatTime(selectedRecommendationUser.lastRefreshAt) }}</time>
						<span v-else>{{ t("admin.ai.neverRefreshed") }}</span>
					</p>
					<div v-if="!selectedRecommendationUser.entries.length" class="rounded border border-flixer-border/50 bg-flixer-background/30 p-3 text-sm text-flixer-muted">{{ t("admin.ai.noCachedRecommendations") }}</div>
					<div v-else class="max-h-96 space-y-3 overflow-y-auto">
						<section v-for="entry in selectedRecommendationUser.entries" :key="entry.key" class="rounded border border-flixer-border/50 bg-flixer-background/30 p-3">
							<h3 class="mb-2 text-xs font-semibold text-flixer-muted">{{ t("admin.ai.recommendationSet", { key: entry.key.slice(0, 12), count: entry.items.length }) }}</h3>
							<ol class="space-y-2">
								<li v-for="item in entry.items" :key="item.id" class="flex items-start justify-between gap-3 text-sm">
									<span class="min-w-0">
										<span class="font-medium">{{ item.title }}</span>
										<span v-if="item.type" class="ml-2 text-xs capitalize text-flixer-muted">{{ item.type }}</span>
										<span v-if="item.reason" class="mt-0.5 block text-xs text-flixer-muted">{{ item.reason }}</span>
									</span>
									<span class="shrink-0 text-xs tabular-nums text-flixer-muted">{{ Math.round(item.score * 100) }}%</span>
								</li>
							</ol>
						</section>
					</div>
				</div>
			</div>
		</AdminSection>

		<AdminSection :title="t('admin.ai.activityTitle')" :description="t('admin.ai.activityDescription')" icon="lucide:activity">
			<div class="max-h-80 overflow-y-auto rounded border border-flixer-border/50 bg-black/20" aria-live="polite" aria-relevant="additions text">
				<p v-if="!activity.length" class="p-4 text-sm text-flixer-muted">{{ t("admin.ai.noActivity") }}</p>
				<ol v-else class="divide-y divide-flixer-border/30">
					<li v-for="event in activity" :key="event.id" class="flex gap-3 px-3 py-2 font-mono text-xs">
						<time class="shrink-0 text-flixer-muted">{{ formatTime(event.timestamp) }}</time>
						<span class="w-16 shrink-0 uppercase text-flixer-muted">{{ event.level }}</span>
						<span class="min-w-0 break-words" :class="eventColor(event)">{{ event.message }}</span>
					</li>
				</ol>
			</div>
		</AdminSection>
	</div>
</template>
