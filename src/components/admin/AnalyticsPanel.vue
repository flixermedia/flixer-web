<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getAnalyticsSnapshot, type AnalyticsSnapshot } from '../../api/analytics'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'
import AdminSection from './AdminSection.vue'
import AnalyticsTrendChart from './AnalyticsTrendChart.vue'
import { dailyCounts } from './analyticsChartData'
import StatusPill from './StatusPill.vue'

const props = defineProps<{ screen: 'overview' | 'video' | 'music' | 'advertising' | 'guide' | 'payments' }>()
const { t } = useI18n()
const data = ref<AnalyticsSnapshot | null>(null)
const loading = ref(true)
const error = ref('')
const adDays = ref<7 | 30 | 90>(30)

const screenIcon = computed(() => {
  switch (props.screen) {
    case 'video':
      return 'lucide:film'
    case 'music':
      return 'lucide:music'
    case 'advertising':
      return 'lucide:megaphone'
    case 'guide':
      return 'lucide:tv'
    case 'payments':
      return 'lucide:credit-card'
    default:
      return 'lucide:bar-chart-3'
  }
})

const maxDailyViews = computed(() => Math.max(1, ...(data.value?.adTrend.map((day) => day.views) ?? [])))
const adPoints = computed(() => dailyCounts((data.value?.adTrend ?? []).map((day) => ({ day: day.day, value: day.views }))))
const adTotals = computed(() =>
  (data.value?.adViews ?? []).reduce(
    (sum, ad) => ({
      views: sum.views + ad.views,
      completed: sum.completed + ad.completed,
      skipped: sum.skipped + ad.skipped,
      clicked: sum.clicked + ad.clicked,
      watched: sum.watched + ad.watched_seconds,
    }),
    { views: 0, completed: 0, skipped: 0, clicked: 0, watched: 0 },
  ),
)
let generation = 0

async function load() {
  const request = ++generation
  loading.value = true
  const [failure, result] = await catchError(getAnalyticsSnapshot(props.screen === 'advertising' ? adDays.value : undefined))
  if (request !== generation) return
  if (failure) error.value = describeRequestError(failure, t('analytics.loadError'))
  else {
    data.value = result
    error.value = ''
  }
  loading.value = false
}

function changeAdDays(value: string | null) {
  if (value === null) return
  adDays.value = Number(value) as 7 | 30 | 90
  void load()
}

onMounted(load)
watch(() => props.screen, load)
onBeforeUnmount(() => {
  generation++
})
</script>

<template>
  <div class="space-y-5">
    <AdminSection :title="t(`analytics.${screen}.title`)" :description="t(`analytics.${screen}.description`)" :icon="screenIcon">
      <template #actions>
        <UiSelect
          v-if="screen === 'advertising'"
          :model-value="String(adDays)"
          :aria-label="t('analytics.advertising.range')"
          :options="[7, 30, 90].map((days) => ({ value: String(days), label: t('analytics.advertising.days', { count: days }) }))"
          @update:model-value="changeAdDays"
        />
        <UiButton type="button" variant="secondary" size="xs" :disabled="loading" @click="load">
          <Icon icon="lucide:refresh-cw" class="size-3.5" :class="loading ? 'animate-spin' : ''" />
          {{ t('analytics.refresh') }}
        </UiButton>
      </template>

      <p v-if="loading" role="status" class="text-sm text-flixer-muted">{{ t('common.loading') }}</p>
      <div v-else-if="error" role="alert" class="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ error }}</div>
      <template v-else-if="data">
        <div v-if="screen === 'overview'" class="grid gap-3 md:grid-cols-3">
          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('analytics.video.title') }}</p>
            <p class="mt-2 font-mono text-2xl font-semibold text-flixer-text">{{ data.video.length }}</p>
            <p class="mt-1 text-xs text-flixer-muted">{{ t('analytics.topRows') }}</p>
          </div>
          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('analytics.music.title') }}</p>
            <p class="mt-2 font-mono text-2xl font-semibold text-flixer-text">{{ data.music.length }}</p>
            <p class="mt-1 text-xs text-flixer-muted">{{ t('analytics.topRows') }}</p>
          </div>
          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('analytics.enabledAds') }}</p>
            <p class="mt-2 font-mono text-2xl font-semibold text-flixer-text">{{ data.advertisements.enabled }} / {{ data.advertisements.total }}</p>
          </div>
        </div>

        <div v-else-if="screen === 'video'" class="space-y-3">
          <p class="text-xs text-flixer-muted">{{ t('analytics.video.note') }}</p>
          <p v-if="!data.video.length" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('analytics.empty') }}</p>
          <div v-else class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
            <table class="w-full border-collapse text-left text-xs">
              <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.content') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.type') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.viewers') }}</th>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.completed') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-flixer-border/40">
                <tr v-for="row in data.video" :key="row.id" class="transition hover:bg-white/[0.02]">
                  <td class="px-4 py-2.5 font-semibold text-flixer-text">{{ row.title }}</td>
                  <td class="px-3 py-2.5"><StatusPill tone="neutral">{{ row.type }}</StatusPill></td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.viewers }}</td>
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ row.completed }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div v-else-if="screen === 'music'" class="space-y-3">
          <p class="text-xs text-flixer-muted">{{ t('analytics.music.note') }}</p>
          <p v-if="!data.music.length" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('analytics.empty') }}</p>
          <div v-else class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
            <table class="w-full border-collapse text-left text-xs">
              <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.content') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.plays') }}</th>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.listeners') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-flixer-border/40">
                <tr v-for="row in data.music" :key="row.id" class="transition hover:bg-white/[0.02]">
                  <td class="px-4 py-2.5 font-semibold text-flixer-text">{{ row.title }}</td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.plays }}</td>
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ row.listeners }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div v-else-if="screen === 'payments'" class="space-y-5">
          <p class="text-xs text-flixer-muted">{{ t('analytics.payments.note') }}</p>
          <p v-if="!data.orders.length" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('analytics.empty') }}</p>
          <div v-else class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
            <table class="w-full border-collapse text-left text-xs">
              <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.currency') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.status') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.orders') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.orderValue') }}</th>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.refunds') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-flixer-border/40">
                <tr v-for="row in data.orders" :key="`${row.currency}:${row.status}`" class="transition hover:bg-white/[0.02]">
                  <td class="px-4 py-2.5 font-mono font-semibold text-flixer-text">{{ row.currency }}</td>
                  <td class="px-3 py-2.5"><StatusPill tone="neutral">{{ row.status }}</StatusPill></td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.orders }}</td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.total_minor }}</td>
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ row.refunded_minor }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <h3 class="text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('analytics.subscriptions') }}</h3>
            <p v-if="!data.subscriptions.length" class="mt-2 text-xs text-flixer-muted">{{ t('analytics.empty') }}</p>
            <div v-else class="mt-3 flex flex-wrap gap-3">
              <div v-for="row in data.subscriptions" :key="row.status" class="rounded-lg border border-flixer-border/60 bg-flixer-surface/40 px-3 py-2 text-xs">
                <span class="text-flixer-muted">{{ row.status }}:</span>
                <span class="ml-1.5 font-mono font-semibold text-flixer-text">{{ row.count }}</span>
              </div>
            </div>
          </div>
        </div>

        <div v-else-if="screen === 'advertising'" class="space-y-4">
          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 text-xs leading-5 text-flixer-muted">
            <p>{{ t('analytics.advertising.note') }}</p>
            <p class="mt-1">{{ t('analytics.advertising.rangeNote') }}</p>
          </div>

          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
              <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('analytics.enabledAds') }}</p>
              <p class="mt-1 font-mono text-xl font-semibold text-flixer-text">{{ data.advertisements.enabled }} / {{ data.advertisements.total }}</p>
            </div>
            <div
              v-for="metric in [
                { label: t('analytics.advertising.views'), value: adTotals.views },
                { label: t('analytics.completed'), value: adTotals.completed },
                { label: t('analytics.advertising.clicked'), value: adTotals.clicked },
                { label: t('analytics.advertising.seconds'), value: Math.round(adTotals.watched) },
              ]"
              :key="metric.label"
              class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5"
            >
              <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ metric.label }}</p>
              <p class="mt-1 font-mono text-xl font-semibold text-flixer-text">{{ metric.value }}</p>
            </div>
          </div>

          <h3 class="pt-2 text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('analytics.advertising.dailyViews') }}</h3>
          <AnalyticsTrendChart v-if="adPoints.length" :points="adPoints" :label="t('analytics.charts.adViews')" />
          <div class="max-h-80 overflow-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
            <table class="w-full border-collapse text-left text-xs">
              <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.advertising.day') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.advertising.views') }}</th>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.advertising.seconds') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-flixer-border/40">
                <tr v-for="day in data.adTrend" :key="day.day" class="transition hover:bg-white/[0.02]">
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ day.day }}</td>
                  <td class="px-3 py-2.5">
                    <span class="font-mono text-flixer-text">{{ day.views }}</span>
                    <div class="mt-1 h-1.5 rounded bg-flixer-primary" :style="{ width: `${day.views / maxDailyViews * 100}%` }" aria-hidden="true" />
                  </td>
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ Math.round(day.watched_seconds) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 class="pt-2 text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('analytics.advertising.byAdvertisement') }}</h3>
          <div v-if="data.adViews.length" class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
            <table class="w-full border-collapse text-left text-xs">
              <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.content') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.advertising.views') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.completed') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.advertising.skipped') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.advertising.clicked') }}</th>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.advertising.seconds') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-flixer-border/40">
                <tr v-for="row in data.adViews" :key="row.id" class="transition hover:bg-white/[0.02]">
                  <td class="px-4 py-2.5 font-semibold text-flixer-text">{{ row.name }}</td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.views }}</td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.completed }}</td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.skipped }}</td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.clicked }}</td>
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ Math.round(row.watched_seconds) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('analytics.empty') }}</p>
        </div>

        <p v-else class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 text-xs text-flixer-muted">{{ t('analytics.guide.unavailable') }}</p>
      </template>
    </AdminSection>
  </div>
</template>
