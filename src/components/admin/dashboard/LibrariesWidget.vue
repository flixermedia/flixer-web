<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { AdminOverview } from '../../../api'
import AdminSection from '../AdminSection.vue'
import { formatBytes } from './dashboardFormat'

defineProps<{ overview: AdminOverview }>()
const { t } = useI18n()
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.libraries')" icon="lucide:folder-heart" class="h-full">
    <ul v-if="overview.libraries.length > 0" class="divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 text-xs">
      <li v-for="lib in overview.libraries" :key="lib.id" class="flex items-center justify-between gap-3 py-2">
        <span class="truncate font-medium text-flixer-text">{{ lib.name }}</span>
        <span class="shrink-0 font-mono text-[11px] tabular-nums text-flixer-muted">
          {{ t('admin.dashboard.itemCount', { count: lib.items }) }} · {{ formatBytes(lib.sizeBytes) }}
        </span>
      </li>
    </ul>
    <p v-else class="rounded-lg border border-dashed border-flixer-border/70 p-4 text-center text-xs text-flixer-muted">{{ t('admin.overview.noLibraries') }}</p>
  </AdminSection>
</template>
