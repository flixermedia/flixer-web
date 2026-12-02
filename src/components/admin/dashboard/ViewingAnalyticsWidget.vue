<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { getViewingAnalytics } from '../../../api/analytics'
import AdminSection from '../AdminSection.vue'
import { useWidgetData } from './useWidgetData'

const { t } = useI18n()
const { data, failed } = useWidgetData(() => getViewingAnalytics(7), 300000)
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.viewing-analytics')" icon="lucide:bar-chart-3" compact class="h-full">
    <template #actions>
      <router-link :to="{ path: '/admin', query: { tab: 'analytics', page: 'analyticsHistory' } }" class="text-xs font-semibold text-flixer-accent hover:underline">
        {{ t('analytics.openHistory') }}
      </router-link>
    </template>
    <p v-if="failed && !data" class="text-xs text-red-200">{{ t('admin.dashboard.loadError') }}</p>
    <div v-else-if="data" class="space-y-2.5 text-xs">
      <p class="text-[11px] text-flixer-muted">{{ t('analytics.viewing.widgetNote') }}</p>
      <dl class="grid grid-cols-3 gap-2">
        <div class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-2.5 py-2">
          <dt class="truncate text-[11px] text-flixer-muted">{{ t('analytics.video.title') }}</dt>
          <dd class="mt-1 font-mono text-lg font-semibold tabular-nums text-flixer-text">{{ data.totals.video_sessions }}</dd>
        </div>
        <div class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-2.5 py-2">
          <dt class="truncate text-[11px] text-flixer-muted">{{ t('analytics.guide.title') }}</dt>
          <dd class="mt-1 font-mono text-lg font-semibold tabular-nums text-flixer-text">{{ data.totals.live_sessions }}</dd>
        </div>
        <div class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-2.5 py-2">
          <dt class="truncate text-[11px] text-flixer-muted">{{ t('analytics.advertising.seconds') }}</dt>
          <dd class="mt-1 font-mono text-lg font-semibold tabular-nums text-flixer-text">{{ Math.round(data.totals.watched_seconds) }}</dd>
        </div>
      </dl>
    </div>
    <p v-else class="text-xs text-flixer-muted">{{ t('common.loading') }}</p>
  </AdminSection>
</template>
