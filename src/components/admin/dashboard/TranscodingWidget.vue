<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminOverview } from '../../../api'
import AdminSection from '../AdminSection.vue'

const props = defineProps<{ overview: AdminOverview }>()
const { t } = useI18n()
const streamer = computed(() => props.overview.server.streamer)
const pct = computed(() => (streamer.value.maxTranscodes > 0 ? Math.min(100, Math.round((streamer.value.activeTranscodes / streamer.value.maxTranscodes) * 100)) : 0))
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.transcoding')" icon="lucide:cpu" class="h-full">
    <p v-if="!streamer.reachable" class="text-xs text-red-200">{{ t('admin.dashboard.offline') }}</p>
    <p v-else-if="!streamer.transcodingAvailable" class="text-xs text-flixer-muted">{{ t('admin.dashboard.transcodingUnavailable') }}</p>
    <div v-else class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 p-3.5">
      <div class="flex items-baseline justify-between gap-2">
        <p class="font-mono text-2xl font-semibold tabular-nums text-flixer-text">
          {{ streamer.activeTranscodes }}
          <span class="text-sm font-normal text-flixer-muted">/ {{ streamer.maxTranscodes }}</span>
        </p>
        <span class="font-mono text-xs font-semibold tabular-nums text-flixer-accent">{{ pct }}%</span>
      </div>
      <div class="mt-2.5 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" :aria-valuenow="pct" aria-valuemin="0" aria-valuemax="100">
        <div class="h-full rounded-full bg-linear-to-r from-flixer-primary to-flixer-cyan transition-all" :style="{ width: `${pct}%` }"></div>
      </div>
      <p class="mt-2 text-xs text-flixer-muted">{{ t('admin.dashboard.streamSessions', { count: streamer.sessions }) }}</p>
    </div>
  </AdminSection>
</template>
