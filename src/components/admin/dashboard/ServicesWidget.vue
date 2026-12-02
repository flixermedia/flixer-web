<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminOverview } from '../../../api'
import StatusPill from '../StatusPill.vue'
import AdminSection from '../AdminSection.vue'

const props = defineProps<{ overview: AdminOverview }>()
const { t } = useI18n()
const services = computed(() => [
  { key: 'streamer', ok: props.overview.server.streamer.reachable },
  { key: 'indexer', ok: props.overview.server.indexer.reachable },
])
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.services')" icon="lucide:heart-pulse" compact class="h-full">
    <ul class="grid grid-cols-2 gap-2 text-xs">
      <li
        v-for="service in services"
        :key="service.key"
        class="flex items-center justify-between gap-2 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-2.5 py-1.5"
      >
        <span class="truncate font-medium text-flixer-text">{{ t(`admin.dashboard.serviceNames.${service.key}`) }}</span>
        <StatusPill :tone="service.ok ? 'good' : 'bad'">{{ service.ok ? t('admin.dashboard.online') : t('admin.dashboard.offline') }}</StatusPill>
      </li>
    </ul>
  </AdminSection>
</template>
