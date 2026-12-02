<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { listMediaRequests } from '../../../api'
import AdminSection from '../AdminSection.vue'
import { useWidgetData } from './useWidgetData'

const { t } = useI18n()
const { data, failed } = useWidgetData(() => listMediaRequests({ scope: 'all', limit: 1 }), 30000)
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.requests')" icon="lucide:inbox" compact class="h-full">
    <p v-if="failed && !data" class="text-xs text-red-200">{{ t('admin.dashboard.loadError') }}</p>
    <template v-else-if="data">
      <p class="font-mono text-2xl font-semibold leading-7 tabular-nums text-flixer-text">
        {{ data.counts.pending ?? 0 }} <span class="font-sans text-xs font-normal text-flixer-muted">{{ t('admin.dashboard.pending') }}</span>
      </p>
      <p class="mt-0.5 truncate text-xs text-flixer-muted">{{ t('admin.dashboard.requestTotals', { approved: data.counts.approved ?? 0, available: data.counts.available ?? 0, failed: data.counts.failed ?? 0 }) }}</p>
    </template>
    <p v-else class="text-xs text-flixer-muted">{{ t('common.loading') }}</p>
  </AdminSection>
</template>
