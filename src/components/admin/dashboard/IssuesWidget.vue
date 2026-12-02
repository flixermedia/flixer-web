<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { listAdminIssueReports } from '../../../api'
import AdminSection from '../AdminSection.vue'
import { useWidgetData } from './useWidgetData'

const { t } = useI18n()
const { data, failed } = useWidgetData(listAdminIssueReports, 30_000)

const openReports = computed(() => (data.value ?? []).filter((item) => item.status === 'open' || item.status === 'in_progress'))
const counts = computed(() => {
  const list = data.value ?? []
  return {
    open: list.filter((item) => item.status === 'open').length,
    inProgress: list.filter((item) => item.status === 'in_progress').length,
    resolved: list.filter((item) => item.status === 'resolved').length,
  }
})
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.issues')" icon="lucide:alert-circle" compact class="h-full">
    <template #actions>
      <router-link :to="{ name: 'issues' }" class="text-xs font-semibold text-flixer-accent hover:underline">
        {{ t('admin.dashboard.viewAll') }}
      </router-link>
    </template>

    <p v-if="failed && !data" class="text-xs text-red-200">{{ t('admin.dashboard.loadError') }}</p>
    <template v-else-if="data">
      <p class="font-mono text-2xl font-semibold tabular-nums text-flixer-text">
        {{ openReports.length }} <span class="font-sans text-xs font-normal text-flixer-muted">{{ t('admin.dashboard.openTickets') }}</span>
      </p>
      <p class="mt-1 text-xs text-flixer-muted">
        {{ t('admin.dashboard.issueTotals', { open: counts.open, inProgress: counts.inProgress, resolved: counts.resolved }) }}
      </p>
      <ul v-if="openReports.length > 0" class="mt-2.5 divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-2.5">
        <li v-for="report in openReports.slice(0, 3)" :key="report.id" class="flex items-center justify-between gap-2 py-1.5 text-xs">
          <span class="min-w-0 truncate text-flixer-text">{{ report.title }}</span>
          <span class="shrink-0 rounded-full border border-flixer-border/70 bg-flixer-surface/80 px-2 py-0.5 text-[10px] font-medium uppercase text-flixer-muted">{{ report.status.replace('_', ' ') }}</span>
        </li>
      </ul>
    </template>
    <p v-else class="text-xs text-flixer-muted">{{ t('common.loading') }}</p>
  </AdminSection>
</template>
