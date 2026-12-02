<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { listAdminUsers } from '../../../api'
import AdminSection from '../AdminSection.vue'
import { useWidgetData } from './useWidgetData'

const { t } = useI18n()
const { data, failed } = useWidgetData(listAdminUsers, 30000)
const summary = computed(() => {
  const users = data.value ?? []
  return { total: users.length, admins: users.filter((u) => u.role === 'admin').length, signedIn: users.filter((u) => u.activeSessions > 0).length, disabled: users.filter((u) => u.disabled).length }
})
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.users')" icon="lucide:users" class="h-full">
    <p v-if="failed && !data" class="text-xs text-red-200">{{ t('admin.dashboard.loadError') }}</p>
    <dl v-else-if="data" class="grid grid-cols-2 gap-2.5 text-xs">
      <div
        v-for="key in ['total', 'admins', 'signedIn', 'disabled'] as const"
        :key="key"
        class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 py-2.5"
      >
        <dt class="text-[11px] font-medium text-flixer-muted">{{ t(`admin.dashboard.userStats.${key}`) }}</dt>
        <dd
          class="mt-1 font-mono text-xl font-semibold tabular-nums"
          :class="key === 'signedIn' && summary.signedIn > 0 ? 'text-emerald-300' : key === 'disabled' && summary.disabled > 0 ? 'text-amber-300' : 'text-flixer-text'"
        >
          {{ summary[key] }}
        </dd>
      </div>
    </dl>
    <p v-else class="text-xs text-flixer-muted">{{ t('common.loading') }}</p>
  </AdminSection>
</template>
