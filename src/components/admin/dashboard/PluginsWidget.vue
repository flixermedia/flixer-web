<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { listPluginInstallations } from '../../../api'
import AdminSection from '../AdminSection.vue'
import { useWidgetData } from './useWidgetData'

const { t } = useI18n()
const { data, failed } = useWidgetData(listPluginInstallations, 60_000)

const summary = computed(() => {
  const list = data.value ?? []
  return {
    total: list.length,
    enabled: list.filter((plugin) => plugin.enabled).length,
    updates: list.filter((plugin) => Boolean(plugin.availableUpdate)).length,
  }
})
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.plugins')" icon="lucide:puzzle" compact class="h-full">
    <template #actions>
      <router-link :to="{ name: 'admin', query: { tab: 'plugins' } }" class="text-xs font-semibold text-flixer-accent hover:underline">
        {{ t('admin.dashboard.viewAll') }}
      </router-link>
    </template>

    <p v-if="failed && !data" class="text-xs text-red-200">{{ t('admin.dashboard.loadError') }}</p>
    <template v-else-if="data">
      <p class="font-mono text-2xl font-semibold tabular-nums text-flixer-text">
        {{ summary.enabled }} <span class="font-sans text-xs font-normal text-flixer-muted">/ {{ summary.total }} {{ t('admin.dashboard.activeLabel') }}</span>
      </p>
      <p class="mt-1 text-xs text-flixer-muted">
        {{ summary.updates > 0 ? t('admin.dashboard.pluginUpdatesAvailable', { count: summary.updates }) : t('admin.dashboard.pluginsUpToDate') }}
      </p>
    </template>
    <p v-else class="text-xs text-flixer-muted">{{ t('common.loading') }}</p>
  </AdminSection>
</template>
