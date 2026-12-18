<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { getIndexerStatus, type IndexerStatus } from '../../../api'
import { useLiveTopic } from '../../../composables/useLive'
import AdminSection from '../AdminSection.vue'
import { useWidgetData } from './useWidgetData'

const { t } = useI18n()
const { data: initialData, failed } = useWidgetData(getIndexerStatus)
const live = useLiveTopic<IndexerStatus>('indexer')
const data = computed(() => live.data.value ?? initialData.value)
const totals = computed(() => {
  const queues = data.value?.queues ?? []
  const sum = (pick: (q: (typeof queues)[number]) => number) => queues.reduce((total, q) => total + pick(q), 0)
  return { pending: sum((q) => q.pending), active: sum((q) => q.active), retry: sum((q) => q.retry), failed: sum((q) => q.failed) }
})
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.queues')" icon="lucide:layers" class="h-full">
    <p v-if="failed && !data" class="text-xs text-red-200">{{ t('admin.dashboard.loadError') }}</p>
    <p v-else-if="data && !data.reachable" class="text-xs text-red-200">{{ t('admin.dashboard.offline') }}</p>
    <dl v-else-if="data" class="grid grid-cols-2 gap-2.5 text-xs">
      <div
        v-for="key in ['active', 'pending', 'retry', 'failed'] as const"
        :key="key"
        class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 py-2.5"
      >
        <dt class="text-[11px] font-medium text-flixer-muted">{{ t(`admin.dashboard.queueStates.${key}`) }}</dt>
        <dd
          class="mt-1 font-mono text-xl font-semibold tabular-nums"
          :class="key === 'failed' && totals.failed > 0 ? 'text-rose-300' : key === 'active' && totals.active > 0 ? 'text-flixer-accent' : 'text-flixer-text'"
        >
          {{ totals[key] }}
        </dd>
      </div>
    </dl>
    <p v-else class="text-xs text-flixer-muted">{{ t('common.loading') }}</p>
  </AdminSection>
</template>
