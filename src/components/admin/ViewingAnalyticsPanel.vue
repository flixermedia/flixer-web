<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getViewingAnalytics, type ViewingAnalytics } from '../../api/analytics'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiSelect from '../ui/UiSelect.vue'
import AdminSection from './AdminSection.vue'
import AnalyticsTrendChart from './AnalyticsTrendChart.vue'
import { dailyCounts } from './analyticsChartData'
import StatusPill from './StatusPill.vue'

const props = defineProps<{ screen: 'video' | 'guide' | 'history' }>()
const { t, locale } = useI18n()
const days = ref<7 | 30 | 90>(30)
const data = ref<ViewingAnalytics | null>(null)
const loading = ref(true)
const error = ref('')

const screenIcon = computed(() => (props.screen === 'video' ? 'lucide:film' : props.screen === 'guide' ? 'lucide:tv' : 'lucide:history'))
const chartPoints = computed(() =>
  dailyCounts(
    (data.value?.daily ?? []).map((row) => ({
      day: row.day,
      value: props.screen === 'video' ? row.video_sessions : row.live_sessions,
    })),
  ),
)
let generation = 0

async function load() {
  const request = ++generation
  loading.value = true
  const [failure, result] = await catchError(getViewingAnalytics(days.value))
  if (request !== generation) return
  if (failure) error.value = describeRequestError(failure, t('analytics.loadError'))
  else {
    data.value = result
    error.value = ''
  }
  loading.value = false
}

function changeDays(value: string | null) {
  if (value === null) return
  days.value = Number(value) as 7 | 30 | 90
  void load()
}

onMounted(load)
onBeforeUnmount(() => {
  generation++
})
</script>

<template>
  <AdminSection :title="t(`analytics.viewing.${screen}`)" :description="t('analytics.viewing.note')" :icon="screenIcon">
    <template #actions>
      <UiSelect
        :model-value="String(days)"
        :aria-label="t('analytics.advertising.range')"
        :options="[7, 30, 90].map((period) => ({ value: String(period), label: t('analytics.advertising.days', { count: period }) }))"
        @update:model-value="changeDays"
      />
    </template>

    <div class="space-y-4">
      <p class="text-xs text-flixer-muted">{{ t('analytics.viewing.rangeNote') }}</p>
      <p v-if="loading" role="status" class="text-sm text-flixer-muted">{{ t('common.loading') }}</p>
      <p v-else-if="error" role="alert" class="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ error }}</p>
      <template v-else-if="data">
        <p v-if="(screen === 'history' && !data.recent.length) || (screen === 'video' && !data.video.length) || (screen === 'guide' && !data.live.length)" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('analytics.empty') }}</p>
        <div v-else class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
          <table class="w-full border-collapse text-left text-xs">
            <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
              <tr v-if="screen === 'history'">
                <th class="px-4 py-2.5 font-semibold">{{ t('analytics.viewing.started') }}</th>
                <th class="px-3 py-2.5 font-semibold">{{ t('analytics.viewing.viewer') }}</th>
                <th class="px-3 py-2.5 font-semibold">{{ t('analytics.content') }}</th>
                <th class="px-3 py-2.5 font-semibold">{{ t('analytics.type') }}</th>
                <th class="px-4 py-2.5 font-semibold">{{ t('analytics.advertising.seconds') }}</th>
              </tr>
              <tr v-else>
                <th class="px-4 py-2.5 font-semibold">{{ t('analytics.content') }}</th>
                <th class="px-3 py-2.5 font-semibold">{{ t('analytics.viewing.sessions') }}</th>
                <th class="px-3 py-2.5 font-semibold">{{ t('analytics.viewers') }}</th>
                <th class="px-4 py-2.5 font-semibold">{{ t('analytics.advertising.seconds') }}</th>
              </tr>
            </thead>
            <tbody v-if="screen === 'history'" class="divide-y divide-flixer-border/40">
              <tr v-for="row in data.recent" :key="row.id" class="transition hover:bg-white/[0.02]">
                <td class="px-4 py-2.5 text-flixer-muted">{{ new Date(row.created_at).toLocaleString(locale) }}</td>
                <td class="px-3 py-2.5 font-medium text-flixer-text">{{ row.viewer }}</td>
                <td class="px-3 py-2.5 font-semibold text-flixer-text">{{ row.title }}</td>
                <td class="px-3 py-2.5"><StatusPill tone="neutral">{{ row.type }}</StatusPill></td>
                <td class="px-4 py-2.5 font-mono text-flixer-text">{{ Math.round(row.watched_seconds) }}</td>
              </tr>
            </tbody>
            <tbody v-else-if="screen === 'video'" class="divide-y divide-flixer-border/40">
              <tr v-for="row in data.video" :key="row.id" class="transition hover:bg-white/[0.02]">
                <td class="px-4 py-2.5 font-semibold text-flixer-text">{{ row.title }} <span class="ml-1 text-[11px] font-normal text-flixer-muted">({{ row.type }})</span></td>
                <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.sessions }}</td>
                <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.viewers }}</td>
                <td class="px-4 py-2.5 font-mono text-flixer-text">{{ Math.round(row.watched_seconds) }}</td>
              </tr>
            </tbody>
            <tbody v-else class="divide-y divide-flixer-border/40">
              <tr v-for="row in data.live" :key="row.id" class="transition hover:bg-white/[0.02]">
                <td class="px-4 py-2.5 font-semibold text-flixer-text">{{ row.name }}</td>
                <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.sessions }}</td>
                <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.viewers }}</td>
                <td class="px-4 py-2.5 font-mono text-flixer-text">{{ Math.round(row.watched_seconds) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <template v-if="screen !== 'history'">
          <h3 class="pt-2 text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('analytics.viewing.daily') }}</h3>
          <AnalyticsTrendChart v-if="chartPoints.length" :points="chartPoints" :label="t('analytics.charts.viewingSessions')" />
          <div class="max-h-80 overflow-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
            <table class="w-full border-collapse text-left text-xs">
              <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.advertising.day') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.viewing.sessions') }}</th>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.advertising.seconds') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-flixer-border/40">
                <tr v-for="row in data.daily" :key="row.day" class="transition hover:bg-white/[0.02]">
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ row.day }}</td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ screen === 'video' ? row.video_sessions : row.live_sessions }}</td>
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ Math.round(screen === 'video' ? row.video_seconds : row.live_seconds) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </template>
    </div>
  </AdminSection>
</template>
