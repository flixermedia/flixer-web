<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { getBackupStatus } from '../../../api'
import AdminSection from '../AdminSection.vue'
import { useWidgetData } from './useWidgetData'

const { t } = useI18n()
const { data, failed } = useWidgetData(getBackupStatus, 60000)
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.backups')" icon="lucide:database" class="h-full">
    <p v-if="failed && !data" class="text-xs text-red-200">{{ t('admin.dashboard.loadError') }}</p>
    <dl v-else-if="data" class="divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 text-xs">
      <div class="flex items-center justify-between gap-3 py-2">
        <dt class="text-flixer-muted">{{ t('admin.dashboard.backupSchedule') }}</dt>
        <dd class="font-medium text-flixer-text">{{ t(`admin.dashboard.schedules.${data.schedule}`) }}</dd>
      </div>
      <div class="flex items-center justify-between gap-3 py-2">
        <dt class="text-flixer-muted">{{ t('admin.dashboard.backupCount') }}</dt>
        <dd class="font-mono font-semibold tabular-nums text-flixer-text">{{ data.backups.length }}</dd>
      </div>
      <div class="flex items-center justify-between gap-3 py-2">
        <dt class="text-flixer-muted">{{ t('admin.dashboard.lastBackup') }}</dt>
        <dd class="font-mono font-medium tabular-nums text-flixer-text">{{ data.backups[0] ? new Date(data.backups[0].createdAt).toLocaleDateString() : '—' }}</dd>
      </div>
    </dl>
    <p v-else class="text-xs text-flixer-muted">{{ t('common.loading') }}</p>
  </AdminSection>
</template>
