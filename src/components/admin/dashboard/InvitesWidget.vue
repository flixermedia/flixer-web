<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { listInvitations } from '../../../api'
import AdminSection from '../AdminSection.vue'
import { useWidgetData } from './useWidgetData'

const { t } = useI18n()
const { data, failed } = useWidgetData(listInvitations, 60_000)

const summary = computed(() => {
  const list = data.value ?? []
  const active = list.filter((inv) => !inv.disabled && (!inv.expiresAt || new Date(inv.expiresAt).getTime() > Date.now()))
  const totalUses = list.reduce((sum, inv) => sum + inv.usedCount, 0)
  return { total: list.length, active: active.length, totalUses }
})
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.invites')" icon="lucide:ticket" compact class="h-full">
    <template #actions>
      <router-link :to="{ name: 'admin', query: { tab: 'invites' } }" class="text-xs font-semibold text-flixer-accent hover:underline">
        {{ t('admin.dashboard.viewAll') }}
      </router-link>
    </template>

    <p v-if="failed && !data" class="text-xs text-red-200">{{ t('admin.dashboard.loadError') }}</p>
    <template v-else-if="data">
      <p class="font-mono text-2xl font-semibold tabular-nums text-flixer-text">
        {{ summary.active }} <span class="font-sans text-xs font-normal text-flixer-muted">{{ t('admin.dashboard.activeInvites') }}</span>
      </p>
      <p class="mt-1 text-xs text-flixer-muted">
        {{ t('admin.dashboard.inviteTotals', { total: summary.total, uses: summary.totalUses }) }}
      </p>
    </template>
    <p v-else class="text-xs text-flixer-muted">{{ t('common.loading') }}</p>
  </AdminSection>
</template>
