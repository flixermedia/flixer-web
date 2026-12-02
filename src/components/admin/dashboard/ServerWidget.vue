<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminOverview } from '../../../api'
import AdminSection from '../AdminSection.vue'
import StatusPill from '../StatusPill.vue'
import { formatUptime } from './dashboardFormat'

const props = defineProps<{ overview: AdminOverview }>()
const { t } = useI18n()

const info = computed(() => {
  const server = props.overview.server
  const streamer = server.streamer
  const transcodes = !streamer.reachable ? '—' : streamer.transcodingAvailable ? `${streamer.activeTranscodes} / ${streamer.maxTranscodes || '∞'}` : t('admin.overview.unavailable')
  return [
    { label: t('admin.overview.serverName'), value: server.name, mono: false },
    { label: t('admin.overview.flixerVersion'), value: `v${server.version}`, mono: true },
    { label: t('admin.overview.operatingSystem'), value: server.os, mono: false },
    { label: 'Node.js', value: server.node, mono: true },
    { label: t('admin.overview.uptime'), value: formatUptime(server.uptimeSeconds), mono: true },
    { label: t('admin.overview.activeStreams'), value: streamer.reachable ? `${streamer.sessions}` : '—', mono: true },
    { label: t('admin.overview.transcodes'), value: transcodes, mono: true },
  ]
})

const services = computed(() => [
  { name: t('admin.overview.streamer'), ok: props.overview.server.streamer.reachable },
  { name: t('admin.overview.indexer'), ok: props.overview.server.indexer.reachable },
])
</script>

<template>
  <AdminSection :title="t('admin.overview.serverTitle')" :description="t('admin.overview.serverDescription')" icon="lucide:server" compact class="h-full">
    <template #actions>
      <div class="flex flex-wrap gap-1.5">
        <StatusPill v-for="service in services" :key="service.name" :tone="service.ok ? 'good' : 'bad'">{{ service.name }}</StatusPill>
      </div>
    </template>
    <dl class="divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 text-xs">
      <div v-for="row in info" :key="row.label" class="flex items-center justify-between gap-4 py-2">
        <dt class="text-flixer-muted">{{ row.label }}</dt>
        <dd class="truncate text-right font-medium text-flixer-text" :class="row.mono && 'font-mono tabular-nums'">{{ row.value }}</dd>
      </div>
    </dl>
  </AdminSection>
</template>
