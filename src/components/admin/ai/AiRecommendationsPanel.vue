<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { AiAdminConfiguration, AiAdminStatus, AiProfile, AiRecommendationCacheUser } from "../../../api/admin";
import AdminSection from "../AdminSection.vue";
import AdminToggle from "../AdminToggle.vue";
import UiButton from "../../ui/UiButton.vue";
import UiSelect from "../../ui/UiSelect.vue";

const props = defineProps<{
	status: AiAdminStatus | null;
	configuration: AiAdminConfiguration;
	saving: boolean;
	aiGpuLocked: boolean;
	recommendationUsers: AiRecommendationCacheUser[];
	selectedRecommendationUserId: string;
	loadingRecommendations: boolean;
	forcingRefresh: boolean;
	clearingRecommendations: boolean;
}>();

const emit = defineEmits<{
	updateConfiguration: [next: AiAdminConfiguration];
	"update:selectedRecommendationUserId": [value: string];
	loadRecommendationCaches: [];
	forceRefreshRecommendations: [];
	clearAllRecommendations: [];
	notifyError: [message: string];
}>();

const { t } = useI18n();
const refreshIntervalInput = ref(String(props.configuration.cacheRefreshIntervalMinutes));

watch(
	() => props.configuration.cacheRefreshIntervalMinutes,
	(value) => {
		refreshIntervalInput.value = String(value);
	},
);

const selectedUser = computed(
	() => props.recommendationUsers.find((u) => u.userId === props.selectedRecommendationUserId) ?? null,
);

function saveRefreshInterval() {
	const minutes = Number.parseInt(refreshIntervalInput.value, 10);
	if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
		emit("notifyError", t("admin.ai.cacheRefreshIntervalError"));
		return;
	}
	emit("updateConfiguration", { ...props.configuration, cacheRefreshIntervalMinutes: minutes });
}
</script>

<template>
	<div class="space-y-4">
		<AdminSection title="Recommendations &amp; Embeddings" description="Configure the recommendation embedding profile, model downloads, and background cache refresh." icon="lucide:sparkles">
			<div class="space-y-4">
				<div class="grid gap-3 sm:grid-cols-3">
					<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
						<span class="block text-xs text-flixer-muted">{{ t("admin.ai.activeProfile") }}</span>
						<span class="mt-1 block text-sm font-semibold">{{ status?.service?.activeProfile ?? "—" }}</span>
					</div>
					<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
						<span class="block text-xs text-flixer-muted">{{ t("admin.ai.cachedUsers") }}</span>
						<span class="mt-1 block text-sm font-semibold">{{ status?.service?.recommendationCache?.entries ?? 0 }}</span>
					</div>
					<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
						<span class="block text-xs text-flixer-muted">Refreshes in progress</span>
						<span class="mt-1 block text-sm font-semibold">{{ status?.service?.recommendationCache?.refreshesInProgress ?? 0 }}</span>
					</div>
				</div>

				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4">
					<AdminToggle
						:model-value="configuration.allowDownloads"
						:label="t('admin.ai.downloads')"
						:description="t('admin.ai.downloadsHint')"
						:disabled="saving || !status || aiGpuLocked"
						@update:model-value="emit('updateConfiguration', { ...configuration, allowDownloads: $event })"
					/>
				</div>

				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
					<div class="grid gap-4 sm:grid-cols-2">
						<label class="block">
							<span class="text-sm font-medium">{{ t("admin.ai.profile") }}</span>
							<span class="mt-1 block text-xs text-flixer-muted">{{ t("admin.ai.profileHint") }}</span>
							<UiSelect
								:model-value="configuration.profile"
								:disabled="saving || !status || aiGpuLocked"
								:options="[
									{ value: 'auto', label: t('admin.ai.profiles.auto') },
									{ value: 'mini', label: t('admin.ai.profiles.mini') },
									{ value: 'micro', label: t('admin.ai.profiles.micro') },
									{ value: 'classic', label: t('admin.ai.profiles.classic') },
								]"
								class="mt-2"
								@update:model-value="emit('updateConfiguration', { ...configuration, profile: $event as AiProfile })"
							/>
						</label>

						<label class="block">
							<span class="text-sm font-medium">{{ t("admin.ai.cacheRefreshInterval") }}</span>
							<span class="mt-1 block text-xs text-flixer-muted">{{ t("admin.ai.cacheRefreshIntervalHint") }}</span>
							<div class="mt-2 flex flex-wrap items-center gap-2">
								<input
									v-model="refreshIntervalInput"
									type="number"
									min="1"
									max="1440"
									step="1"
									:disabled="saving || !status || aiGpuLocked"
									class="w-24 rounded border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-50"
								/>
								<span class="text-sm text-flixer-muted">{{ t("admin.ai.minutes") }}</span>
								<UiButton variant="outline" size="xs" :disabled="saving || !status || aiGpuLocked" @click="saveRefreshInterval">{{ t("common.save") }}</UiButton>
								<UiButton variant="outline" size="xs" :disabled="clearingRecommendations || !status?.available" @click="emit('clearAllRecommendations')">
									{{ clearingRecommendations ? "Clearing…" : "Clear all caches" }}
								</UiButton>
							</div>
						</label>
					</div>
				</div>
			</div>
		</AdminSection>

		<AdminSection :title="t('admin.ai.userRecommendationsTitle')" :description="t('admin.ai.userRecommendationsDescription')" icon="lucide:users">
			<template #actions>
				<div class="flex flex-wrap gap-2">
					<UiButton variant="outline" size="xs" :disabled="loadingRecommendations" @click="emit('loadRecommendationCaches')">
						{{ loadingRecommendations ? t("admin.ai.loadingRecommendations") : t("admin.ai.refreshList") }}
					</UiButton>
					<UiButton variant="outline" size="xs" :disabled="!selectedUser || !configuration.enabled || forcingRefresh || aiGpuLocked" @click="emit('forceRefreshRecommendations')">
						{{ forcingRefresh ? t("admin.ai.forceRefreshing") : t("admin.ai.forceRefresh") }}
					</UiButton>
				</div>
			</template>

			<div v-if="loadingRecommendations && !recommendationUsers.length" class="h-24 animate-pulse rounded-xl bg-white/5" />
			<p v-else-if="!recommendationUsers.length" class="text-sm text-flixer-muted">{{ t("admin.ai.noCachedRecommendations") }}</p>
			<div v-else class="space-y-4">
				<label class="block max-w-md">
					<span class="text-sm font-medium">{{ t("admin.ai.selectUser") }}</span>
					<UiSelect
						:model-value="selectedRecommendationUserId"
						:options="recommendationUsers.map((user) => ({ value: user.userId, label: `${user.displayName} (@${user.username})` }))"
						class="mt-2"
						@update:model-value="emit('update:selectedRecommendationUserId', $event)"
					/>
				</label>

				<div v-if="selectedUser" class="space-y-3">
					<p class="text-xs text-flixer-muted">
						{{ t("admin.ai.lastRecommendationRefresh") }}: {{ selectedUser.lastRefreshAt ? new Date(selectedUser.lastRefreshAt).toLocaleString() : t("admin.ai.neverRefreshed") }}
					</p>
					<p v-if="!selectedUser.entries.length" class="text-sm text-flixer-muted">{{ t("admin.ai.noCachedRecommendations") }}</p>
					<div v-for="entry in selectedUser.entries" :key="entry.key" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
						<div class="mb-2 flex items-center justify-between gap-2">
							<span class="font-mono text-xs text-flixer-muted">{{ entry.key }}</span>
							<span class="text-xs text-flixer-muted">{{ entry.items.length }} {{ t("admin.ai.itemsCount") }}</span>
						</div>
						<ul class="space-y-1.5 text-sm">
							<li v-for="item in entry.items" :key="item.id" class="flex items-center justify-between gap-3">
								<span class="min-w-0 truncate">
									{{ item.title }}
									<span v-if="item.type" class="text-xs text-flixer-muted">({{ item.type }})</span>
									<span v-if="item.reason" class="text-xs text-flixer-muted">· {{ item.reason }}</span>
								</span>
								<span class="shrink-0 font-mono text-xs text-flixer-muted">{{ Math.round(item.score * 100) }}%</span>
							</li>
						</ul>
					</div>
				</div>
			</div>
		</AdminSection>
	</div>
</template>
