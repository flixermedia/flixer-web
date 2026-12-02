<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminOverview } from '../../../api'
import AdminSection from '../AdminSection.vue'
import { formatBytes } from './dashboardFormat'

const props = defineProps<{ overview: AdminOverview }>()
const { t } = useI18n()

const totalDisk = computed(() => props.overview.storage.disks.reduce((sum, disk) => sum + disk.totalBytes, 0))
const freeDisk = computed(() => props.overview.storage.disks.reduce((sum, disk) => sum + disk.freeBytes, 0))
const diskUsedPct = computed(() => (totalDisk.value > 0 ? Math.round(((totalDisk.value - freeDisk.value) / totalDisk.value) * 100) : 0))
</script>

<template>
  <AdminSection :title="t('admin.overview.storageTitle')" :description="t('admin.overview.storageDescription')" icon="lucide:hard-drive" class="h-full">
    <div class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 p-3">
      <div class="flex items-baseline justify-between gap-2">
        <p class="text-2xl font-semibold tabular-nums text-flixer-text">
          {{ formatBytes(overview.storage.usedBytes) }}
        </p>
        <span class="text-xs text-flixer-muted">{{ t('admin.overview.inLibraries') }}</span>
      </div>
      <template v-if="totalDisk > 0">
        <div class="mt-2.5 flex items-center gap-2.5">
          <div class="h-2 flex-1 overflow-hidden rounded-full bg-white/10" role="progressbar" :aria-valuenow="diskUsedPct" aria-valuemin="0" aria-valuemax="100">
            <div class="h-full rounded-full bg-linear-to-r from-flixer-primary to-flixer-cyan transition-all" :style="{ width: `${diskUsedPct}%` }"></div>
          </div>
          <span class="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-flixer-accent">{{ diskUsedPct }}%</span>
        </div>
        <p class="mt-1.5 text-[11px] text-flixer-muted">{{ t('admin.overview.diskFree', { free: formatBytes(freeDisk), total: formatBytes(totalDisk) }) }}</p>
      </template>
    </div>

    <ul class="mt-3 divide-y divide-flixer-border/40 text-xs">
      <li v-for="lib in overview.libraries" :key="lib.id" class="flex items-center justify-between gap-4 py-1.5">
        <span class="truncate text-flixer-muted">{{ lib.name }}</span>
        <span class="shrink-0 font-mono font-medium tabular-nums text-flixer-text">{{ formatBytes(lib.sizeBytes) }}</span>
      </li>
      <li v-if="overview.libraries.length === 0" class="py-1.5 text-flixer-muted">{{ t('admin.overview.noLibraries') }}</li>
    </ul>
  </AdminSection>
</template>
