<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import {
	clearAiKaraokeCache,
	clearAiRecommendationCaches,
	downloadAiModel,
	forceRefreshAiRecommendations,
	getAiAdminStatus,
	getAiGpuStatus,
	getAiRecommendationCaches,
	installAiGpuLibs,
	retryAiModel,
	saveAiAdminConfiguration,
	type AiActivityEvent,
	type AiAdminConfiguration,
	type AiAdminStatus,
	type AiGpuStatus,
	type AiRecommendationCacheUser,
} from "../../api/admin";
import { getAccessToken } from "../../api/client";
import { notify } from "../../composables/notify";
import { describeRequestError } from "../../composables/useProfile";
import { catchError } from "../../utils/catchError";
import AiOverviewPanel from "./ai/AiOverviewPanel.vue";
import AiServicePanel from "./ai/AiServicePanel.vue";
import AiRecommendationsPanel from "./ai/AiRecommendationsPanel.vue";
import AiKaraokePanel from "./ai/AiKaraokePanel.vue";
import AiLyricsPanel from "./ai/AiLyricsPanel.vue";
import AiRadioPanel from "./ai/AiRadioPanel.vue";
import AiActivityPanel from "./ai/AiActivityPanel.vue";

export type AiScreen = "all" | "settings" | "service" | "recommendations" | "karaoke" | "lyrics" | "radio" | "activity";

const props = withDefaults(defineProps<{ screen?: AiScreen }>(), { screen: "all" });

const { t } = useI18n();
const configuration = ref<AiAdminConfiguration>({
	enabled: false,
	profile: "auto",
	allowDownloads: true,
	cacheRefreshIntervalMinutes: 10,
	karaokeEnabled: true,
	karaokeModel: "UVR-MDX-NET-Inst_HQ_3.onnx",
	karaokeCacheMaxGb: 10,
	karaokeStemFormat: "opus",
	karaokeIdleUnloadSeconds: 0,
	lyricsSyncEnabled: true,
	lyricsSyncModel: "base",
	lyricsSyncComputeType: "auto",
	lyricsSyncIdleUnloadSeconds: 0,
	radioDjIdleUnloadSeconds: 300,
	computeMode: "auto",
	gpuDeviceIndex: null,
	cpuThreads: 0,
	cudaVersion: "auto",
});
const clearingKaraoke = ref(false);
const clearingRecommendations = ref(false);
const status = ref<AiAdminStatus | null>(null);
const gpuStatus = ref<AiGpuStatus | null>(null);
const startingGpuInstall = ref(false);
let gpuSocket: WebSocket | null = null;
let statusSocket: WebSocket | null = null;
let statusReconnectTimer: ReturnType<typeof setTimeout> | undefined;
let unmounted = false;
const recommendationUsers = ref<AiRecommendationCacheUser[]>([]);
const selectedRecommendationUserId = ref("");
const loading = ref(true);
const saving = ref(false);
const retrying = ref(false);
const downloadingTarget = ref<string | null>(null);
const loadingRecommendations = ref(false);
const forcingRefresh = ref(false);
const loadError = ref("");
const activityPaused = ref(false);
const frozenEvents = ref<AiActivityEvent[]>([]);
let refreshing = false;
let hasLoaded = false;

const liveEvents = computed(() => {
	if (activityPaused.value) return frozenEvents.value;
	return status.value?.events ?? [];
});

function setActivityPaused(value: boolean) {
	if (value && !activityPaused.value) {
		frozenEvents.value = [...(status.value?.events ?? [])];
	}
	activityPaused.value = value;
}

const aiGpuLocked = computed(() => Boolean(gpuStatus.value?.gpuDetected && !gpuStatus.value.installed && configuration.value.computeMode !== "cpu"));
const configurationOutOfSync = computed(() => {
	const service = status.value?.service;
	return Boolean(
		service &&
			(service.enabled !== configuration.value.enabled ||
				service.requestedProfile !== configuration.value.profile ||
				service.allowDownloads !== configuration.value.allowDownloads ||
				service.recommendationCache?.refreshIntervalMinutes !== configuration.value.cacheRefreshIntervalMinutes),
	);
});

function showSection(section: Exclude<AiScreen, "all">): boolean {
	return props.screen === "all" || props.screen === section;
}

onMounted(() => {
	void refresh();
	connectStatusSocket();
	if (showSection("recommendations")) {
		void loadRecommendationCaches();
	}
});

onBeforeUnmount(() => {
	unmounted = true;
	if (statusReconnectTimer) clearTimeout(statusReconnectTimer);
	statusSocket?.close();
	statusSocket = null;
	gpuSocket?.close();
	gpuSocket = null;
});

function applyAdminStatus(result: AiAdminStatus) {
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
	loading.value = false;
}

function connectStatusSocket() {
	if (unmounted || statusSocket || typeof window === "undefined") return;
	const token = getAccessToken();
	if (!token) return;
	const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
	const ws = new WebSocket(`${proto}//${window.location.host}/api/admin/ai/live`);
	statusSocket = ws;
	ws.addEventListener("open", () => {
		ws.send(JSON.stringify({ type: "auth", token }));
	});
	ws.addEventListener("message", (event) => {
		try {
			const msg = JSON.parse(String(event.data)) as { type?: string; status?: AiAdminStatus };
			if (msg.type === "snapshot" && msg.status) {
				applyAdminStatus(msg.status);
			}
		} catch {
			// Ignore malformed frames.
		}
	});
	ws.addEventListener("close", () => {
		if (statusSocket === ws) statusSocket = null;
		if (!unmounted && !statusReconnectTimer) {
			statusReconnectTimer = setTimeout(() => {
				statusReconnectTimer = undefined;
				connectStatusSocket();
			}, 3000);
		}
	});
}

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
		applyAdminStatus(result);
		if (!result.service?.gpu) {
			const [gpuError, gpu] = await catchError(getAiGpuStatus());
			if (!gpuError && gpu) {
				gpuStatus.value = gpu;
				if (gpu.status === "installing") connectGpuSocket();
			}
		}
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
		if (next.cudaVersion !== previous.cudaVersion) {
			connectGpuSocket();
		}
	} finally {
		saving.value = false;
	}
}

async function handleClearKaraokeCache() {
	clearingKaraoke.value = true;
	try {
		const [error, result] = await catchError(clearAiKaraokeCache());
		if (error) {
			notify.error(describeRequestError(error, t("admin.ai.karaokeClearError")));
			return;
		}
		notify.success(t("admin.ai.karaokeCleared", { count: result.removedTracks }));
		await refresh();
	} finally {
		clearingKaraoke.value = false;
	}
}

async function handleClearAllRecommendations() {
	clearingRecommendations.value = true;
	try {
		const [error] = await catchError(clearAiRecommendationCaches());
		if (error) {
			notify.error(describeRequestError(error, "Couldn't clear recommendation caches."));
			return;
		}
		notify.success("Recommendation caches cleared.");
		await Promise.all([refresh(), loadRecommendationCaches()]);
	} finally {
		clearingRecommendations.value = false;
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

async function downloadModel(target: "radio_dj" | "karaoke" | "lyrics_sync" | "recommender") {
	downloadingTarget.value = target;
	try {
		const [error] = await catchError(downloadAiModel(target));
		if (error) notify.error(describeRequestError(error, "Could not load model."));
		else {
			notify.success("Model ready.");
			await refresh();
		}
	} finally {
		downloadingTarget.value = null;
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
	const user = recommendationUsers.value.find((u) => u.userId === selectedRecommendationUserId.value) ?? null;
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
</script>

<template>
	<div class="space-y-4">
		<AiOverviewPanel
			v-if="showSection('settings')"
			:status="status"
			:gpu-status="gpuStatus"
			:configuration="configuration"
			:loading="loading"
			:saving="saving"
			:starting-gpu-install="startingGpuInstall"
			:load-error="loadError"
			:configuration-out-of-sync="configurationOutOfSync"
			:ai-gpu-locked="aiGpuLocked"
			@update-configuration="updateConfiguration"
			@start-gpu-install="startGpuInstall"
			@notify-error="notify.error"
		/>

		<AiServicePanel
			v-if="showSection('service')"
			:status="status"
			:configuration="configuration"
			:retrying="retrying"
			:saving="saving"
			:downloading-target="downloadingTarget"
			:ai-gpu-locked="aiGpuLocked"
			@retry-model="retryModel"
			@download-model="downloadModel"
		/>

		<AiRecommendationsPanel
			v-if="showSection('recommendations')"
			:status="status"
			:configuration="configuration"
			:saving="saving"
			:ai-gpu-locked="aiGpuLocked"
			:recommendation-users="recommendationUsers"
			:selected-recommendation-user-id="selectedRecommendationUserId"
			:loading-recommendations="loadingRecommendations"
			:forcing-refresh="forcingRefresh"
			:clearing-recommendations="clearingRecommendations"
			@update:selected-recommendation-user-id="selectedRecommendationUserId = $event"
			@update-configuration="updateConfiguration"
			@load-recommendation-caches="loadRecommendationCaches"
			@force-refresh-recommendations="forceRefreshRecommendations"
			@clear-all-recommendations="handleClearAllRecommendations"
			@notify-error="notify.error"
		/>

		<AiKaraokePanel
			v-if="showSection('karaoke')"
			:status="status"
			:configuration="configuration"
			:saving="saving"
			:clearing-karaoke="clearingKaraoke"
			:downloading-target="downloadingTarget"
			:ai-gpu-locked="aiGpuLocked"
			@update-configuration="updateConfiguration"
			@clear-karaoke-cache="handleClearKaraokeCache"
			@download-model="downloadModel"
			@notify-error="notify.error"
		/>

		<AiLyricsPanel
			v-if="showSection('lyrics')"
			:status="status"
			:configuration="configuration"
			:saving="saving"
			:downloading-target="downloadingTarget"
			:ai-gpu-locked="aiGpuLocked"
			@update-configuration="updateConfiguration"
			@download-model="downloadModel"
			@notify-error="notify.error"
		/>

		<AiRadioPanel
			v-if="showSection('radio')"
			:status="status"
			:configuration="configuration"
			:saving="saving"
			:downloading-target="downloadingTarget"
			@update-configuration="updateConfiguration"
			@download-model="downloadModel"
			@notify-error="notify.error"
		/>

		<AiActivityPanel
			v-if="showSection('activity')"
			:status="status"
			:gpu-status="gpuStatus"
			:events="liveEvents"
			:paused="activityPaused"
			@update:paused="setActivityPaused"
		/>
	</div>
</template>
