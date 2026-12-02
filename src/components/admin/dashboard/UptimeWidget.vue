<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { AdminOverview } from '../../../api'
import AdminSection from '../AdminSection.vue'
import { formatUptime } from './dashboardFormat'

defineProps<{ overview: AdminOverview }>()
const { t } = useI18n()
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.uptime')" icon="lucide:timer" class="h-full">
    <div class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 p-3.5">
      <p class="font-mono text-3xl font-semibold tabular-nums text-flixer-text">{{ formatUptime(overview.server.uptimeSeconds) }}</p>
      <p class="mt-1.5 text-xs text-flixer-muted">{{ overview.server.name }} · <span class="font-mono">v{{ overview.server.version }}</span></p>
    </div>
  </AdminSection>
</template>
