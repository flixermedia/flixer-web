<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getMusicAnalytics, getOrderAnalytics, type MusicAnalytics, type OrderAnalytics } from '../../api/analytics'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiSelect from '../ui/UiSelect.vue'
import AdminSection from './AdminSection.vue'
import AnalyticsTrendChart from './AnalyticsTrendChart.vue'
import { dailyCounts } from './analyticsChartData'
import StatusPill from './StatusPill.vue'

const props = defineProps<{ screen: 'music' | 'orders' }>()
const { t } = useI18n()
const days = ref<7 | 30 | 90>(30)
const music = ref<MusicAnalytics | null>(null)
const orders = ref<OrderAnalytics | null>(null)
const loading = ref(true)
const error = ref('')
const musicPoints = computed(() => dailyCounts((music.value?.daily ?? []).map((row) => ({ day: row.day, value: row.plays }))))
const orderPoints = computed(() => dailyCounts((orders.value?.rows ?? []).map((row) => ({ day: row.day, value: row.orders }))))
let generation = 0

async function load() {
  const request = ++generation
  loading.value = true
  if (props.screen === 'music') {
    const [failure, result] = await catchError(getMusicAnalytics(days.value))
    if (request !== generation) return
    if (failure) error.value = describeRequestError(failure, t('analytics.loadError'))
    else {
      music.value = result
      error.value = ''
    }
  } else {
    const [failure, result] = await catchError(getOrderAnalytics(days.value))
    if (request !== generation) return
    if (failure) error.value = describeRequestError(failure, t('analytics.loadError'))
    else {
      orders.value = result
      error.value = ''
    }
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
  <AdminSection :title="t(`analytics.period.${screen}`)" :description="t(`analytics.period.${screen}Note`)" :icon="screen === 'music' ? 'lucide:music' : 'lucide:credit-card'">
    <template #actions>
      <UiSelect
        :model-value="String(days)"
        :aria-label="t('analytics.advertising.range')"
        :options="[7, 30, 90].map((period) => ({ value: String(period), label: t('analytics.advertising.days', { count: period }) }))"
        @update:model-value="changeDays"
      />
    </template>

    <div class="space-y-4">
      <p class="text-xs text-flixer-muted">{{ t('analytics.period.rangeNote') }}</p>
      <p v-if="loading" role="status" class="text-sm text-flixer-muted">{{ t('common.loading') }}</p>
      <p v-else-if="error" role="alert" class="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ error }}</p>

      <template v-else-if="screen === 'music' && music">
        <p v-if="!music.tracks.length" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('analytics.empty') }}</p>
        <template v-else>
          <h3 class="text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('analytics.period.topTracks') }}</h3>
          <div class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
            <table class="w-full border-collapse text-left text-xs">
              <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.content') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.plays') }}</th>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.listeners') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-flixer-border/40">
                <tr v-for="row in music.tracks" :key="row.id" class="transition hover:bg-white/[0.02]">
                  <td class="px-4 py-2.5 font-semibold text-flixer-text">{{ row.title }}</td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.plays }}</td>
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ row.listeners }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 class="pt-2 text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('analytics.period.dailyMusic') }}</h3>
          <AnalyticsTrendChart v-if="musicPoints.length" :points="musicPoints" :label="t('analytics.charts.musicPlays')" />
          <div class="max-h-80 overflow-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
            <table class="w-full border-collapse text-left text-xs">
              <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.advertising.day') }}</th>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.plays') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-flixer-border/40">
                <tr v-for="row in music.daily" :key="row.day" class="transition hover:bg-white/[0.02]">
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ row.day }}</td>
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ row.plays }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </template>

      <template v-else-if="orders">
        <p v-if="!orders.rows.length" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('analytics.empty') }}</p>
        <template v-else>
          <h3 class="text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('analytics.charts.orderCount') }}</h3>
          <p class="text-xs text-flixer-muted">{{ t('analytics.charts.orderCountNote') }}</p>
          <AnalyticsTrendChart :points="orderPoints" :label="t('analytics.charts.orderCount')" />
          <div class="max-h-96 overflow-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
            <table class="w-full border-collapse text-left text-xs">
              <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.advertising.day') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.type') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.currency') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.status') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.orders') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('analytics.orderValue') }}</th>
                  <th class="px-4 py-2.5 font-semibold">{{ t('analytics.refunds') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-flixer-border/40">
                <tr v-for="row in orders.rows" :key="`${row.day}:${row.kind}:${row.currency}:${row.status}`" class="transition hover:bg-white/[0.02]">
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ row.day }}</td>
                  <td class="px-3 py-2.5 text-flixer-text">{{ row.kind }}</td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.currency }}</td>
                  <td class="px-3 py-2.5"><StatusPill tone="neutral">{{ row.status }}</StatusPill></td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.orders }}</td>
                  <td class="px-3 py-2.5 font-mono text-flixer-text">{{ row.total_minor }}</td>
                  <td class="px-4 py-2.5 font-mono text-flixer-text">{{ row.refunded_minor }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </template>
    </div>
  </AdminSection>
</template>
