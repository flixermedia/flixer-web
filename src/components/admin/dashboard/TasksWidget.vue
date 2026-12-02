<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listAdminScheduledTasks, runAdminScheduledTask } from '../../../api'
import { notify } from '../../../composables/notify'
import { describeRequestError } from '../../../composables/useProfile'
import { catchError } from '../../../utils/catchError'
import AdminSection from '../AdminSection.vue'
import { useWidgetData } from './useWidgetData'

const { t } = useI18n()
const { data, failed, refresh } = useWidgetData(listAdminScheduledTasks, 20_000)
const runningId = ref<string | null>(null)

const summary = computed(() => {
  const tasks = data.value ?? []
  return {
    total: tasks.length,
    enabled: tasks.filter((task) => task.enabled).length,
    running: tasks.filter((task) => task.state === 'running').length,
    failed: tasks.filter((task) => task.state === 'failed' || Boolean(task.lastError)).length,
  }
})

const featured = computed(() =>
  [...(data.value ?? [])]
    .sort((a, b) => Number(b.state === 'running') - Number(a.state === 'running') || Number(b.enabled) - Number(a.enabled))
    .slice(0, 3),
)

async function triggerTask(id: string) {
  if (runningId.value) return
  runningId.value = id
  const [error] = await catchError(runAdminScheduledTask(id))
  runningId.value = null
  if (error) {
    notify.error(describeRequestError(error, t('errors.generic')))
    return
  }
  notify.success(t('admin.dashboard.taskQueued'))
  void refresh()
}
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.tasks')" icon="lucide:clock" compact class="h-full">
    <template #actions>
      <router-link :to="{ name: 'admin', query: { tab: 'library', page: 'tasks' } }" class="text-xs font-semibold text-flixer-accent hover:underline">
        {{ t('admin.dashboard.viewAll') }}
      </router-link>
    </template>

    <p v-if="failed && !data" class="text-xs text-red-200">{{ t('admin.dashboard.loadError') }}</p>
    <template v-else-if="data">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <p class="font-mono text-2xl font-semibold tabular-nums text-flixer-text">
          {{ summary.enabled }} <span class="font-sans text-xs font-normal text-flixer-muted">/ {{ summary.total }} {{ t('admin.dashboard.enabledLabel') }}</span>
        </p>
        <span v-if="summary.failed > 0" class="rounded-full border border-rose-400/30 bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-200">
          {{ summary.failed }} {{ t('admin.dashboard.failedLabel') }}
        </span>
      </div>
      <ul class="mt-2.5 divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-2.5">
        <li v-for="task in featured" :key="task.id" class="flex items-center justify-between gap-2 py-1.5 text-xs">
          <span class="flex min-w-0 items-center gap-2">
            <span class="size-1.5 shrink-0 rounded-full" :class="task.state === 'running' ? 'bg-flixer-accent animate-pulse' : task.enabled ? 'bg-emerald-400' : 'bg-flixer-border'"></span>
            <span class="truncate text-flixer-text">{{ task.name }}</span>
          </span>
          <Button
            type="button"
            class="shrink-0 rounded-md border border-flixer-border/80 bg-flixer-surface/80 px-2 py-0.5 text-[11px] font-semibold text-flixer-text transition hover:border-flixer-accent/50 hover:bg-flixer-primary/20 disabled:opacity-40"
            :disabled="task.state === 'running' || runningId === task.id"
            @click="triggerTask(task.id)"
          >
            {{ task.state === 'running' ? t('admin.dashboard.running') : t('admin.dashboard.runNow') }}
          </Button>
        </li>
      </ul>
    </template>
    <p v-else class="text-xs text-flixer-muted">{{ t('common.loading') }}</p>
  </AdminSection>
</template>
