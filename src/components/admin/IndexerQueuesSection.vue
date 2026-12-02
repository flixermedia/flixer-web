<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { cancelActiveIndexerTasks, clearAllPendingIndexerTasks, getIndexerStatus, INDEXER_QUEUES, setIndexerConcurrency, setIndexerQueuePaused, type IndexerQueueName, type IndexerQueueStats, type IndexerStatus } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import { useLiveTopic } from '../../composables/useLive'
import AdminSection from './AdminSection.vue'
import StatusPill from './StatusPill.vue'
import { confirmAction } from '../../composables/confirm'
import { Input } from '@ui-sdk/vue/input'
import UiButton from '../ui/UiButton.vue'

const { t } = useI18n()

const status = ref<IndexerStatus | null>(null)
const error = ref('')
const workers = reactive<Partial<Record<IndexerQueueName, number>>>({})
const dirty = ref(false)
const saving = ref(false)
const busyQueue = ref<IndexerQueueName | null>(null)
const cancelling = ref(false)
const clearingPending = ref(false)

const anyActive = computed(() => (status.value?.queues ?? []).some((entry) => entry.active + entry.pending > 0))
const anyPending = computed(() => (status.value?.queues ?? []).some((entry) => entry.pending > 0))

function statsFor(queue: IndexerQueueName): IndexerQueueStats | undefined {
  return status.value?.queues.find((entry) => entry.queue === queue)
}

function apply(next: IndexerStatus) {
  status.value = next
  error.value = ''
  // Don't overwrite numbers the admin is typing.
  if (!dirty.value) for (const queue of INDEXER_QUEUES) workers[queue] = next.concurrency[queue]
}

async function refresh() {
  const [requestError, result] = await catchError(getIndexerStatus())
  if (requestError) {
    error.value = describeRequestError(requestError, t('admin.indexer.loadError'))
  } else {
    apply(result)
  }
}

async function togglePause(queue: IndexerQueueName) {
  busyQueue.value = queue
  try {
    const [error] = await catchError(setIndexerQueuePaused(queue, !statsFor(queue)?.paused))
    if (error) notify.error(describeRequestError(error, t('admin.indexer.queueError')))
  } finally {
    busyQueue.value = null
  }
}

async function cancelRunning(queues: IndexerQueueName[]) {
  if (!(await confirmAction(t(queues.length > 1 ? 'admin.indexer.cancelAllRunningConfirm' : 'admin.indexer.cancelRunningConfirm'), { danger: true }))) return
  cancelling.value = true
  try {
    let n = 0
    let requestError: Error | undefined
    // A second pass catches work that upstream tasks queued while they were being cancelled.
    for (let pass = 0; pass < (queues.length > 1 ? 2 : 1); pass++) {
      for (const queue of queues) {
        const [error, cancelled] = await catchError(cancelActiveIndexerTasks(queue))
        if (error) {
          requestError = error
          break
        }
        n += cancelled
      }
      if (requestError) break
    }
    if (requestError) {
      notify.error(describeRequestError(requestError, t('admin.indexer.queueError')))
    } else {
      notify.success(t('admin.indexer.cancelledRunning', { n }))
      await refresh()
    }
  } finally {
    cancelling.value = false
  }
}

async function clearPending() {
  if (!(await confirmAction(t('admin.indexer.clearAllPendingConfirm'), { danger: true }))) return
  clearingPending.value = true
  try {
    const [error, result] = await catchError(clearAllPendingIndexerTasks())
    if (error) {
      notify.error(describeRequestError(error, t('admin.indexer.clearPendingError')))
      return
    }

    await refresh()
    if (result.failures.length) {
      for (const failure of result.failures) {
        console.error(`[admin-indexer] Could not clear pending tasks from "${failure.queue}"`, failure.error)
      }
      notify.error(t('admin.indexer.clearedAllPendingPartial', {
        n: result.cleared,
        queues: result.failures.map(({ queue }) => queue).join(', '),
      }))
    } else {
      notify.success(t('admin.indexer.clearedAllPending', { n: result.cleared }))
    }
  } finally {
    clearingPending.value = false
  }
}

async function saveWorkers() {
  saving.value = true
  try {
    const counts: Partial<Record<IndexerQueueName, number>> = {}
    for (const queue of INDEXER_QUEUES) if (typeof workers[queue] === 'number') counts[queue] = workers[queue]
    const [error, result] = await catchError(setIndexerConcurrency(counts))
    if (error) {
      notify.error(describeRequestError(error, t('admin.indexer.workersError')))
    } else {
      status.value = result
      dirty.value = false
      notify.success(t('admin.indexer.workersSaved'))
    }
  } finally {
    saving.value = false
  }
}

onMounted(refresh)

const live = useLiveTopic<IndexerStatus>('indexer')
watch(live.data, (value) => {
  if (value) apply(value)
})
</script>

<template>
  <AdminSection :title="t('admin.indexer.queuesTitle')" :description="t('admin.indexer.queuesDescription')" icon="lucide:layers">
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <UiButton variant="danger" size="xs" :disabled="clearingPending || cancelling || !anyPending || !status?.reachable" @click="clearPending">{{ t('admin.indexer.clearAllPending') }}</UiButton>
        <UiButton variant="danger" size="xs" :disabled="cancelling || clearingPending || !anyActive || !status?.reachable" @click="cancelRunning([...INDEXER_QUEUES])">{{ t('admin.indexer.cancelAllRunning') }}</UiButton>
        <UiButton variant="primary" size="xs" :disabled="!dirty || saving || !status?.reachable" @click="saveWorkers">{{ t('admin.indexer.saveWorkers') }}</UiButton>
      </div>
    </template>

    <p v-if="error" role="alert" class="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ error }}</p>
    <p v-else-if="status && !status.reachable" role="alert" class="mb-3 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{{ t('admin.indexer.offline') }}</p>

    <div class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
      <table class="w-full min-w-[40rem] text-left text-xs">
        <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
          <tr>
            <th class="px-4 py-2.5 font-semibold">{{ t('admin.indexer.queue') }}</th>
            <th class="px-3 py-2.5 font-semibold">{{ t('admin.indexer.pending') }}</th>
            <th class="px-3 py-2.5 font-semibold">{{ t('admin.indexer.active') }}</th>
            <th class="px-3 py-2.5 font-semibold">{{ t('admin.indexer.retry') }}</th>
            <th class="px-3 py-2.5 font-semibold">{{ t('admin.indexer.failed') }}</th>
            <th class="px-3 py-2.5 font-semibold">{{ t('admin.indexer.workers') }}</th>
            <th class="px-4 py-2.5 text-right font-semibold"></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-flixer-border/40">
          <tr v-for="queue in INDEXER_QUEUES" :key="queue" class="transition hover:bg-white/[0.02]">
            <td class="px-4 py-2.5">
              <div class="flex items-center gap-2">
                <span class="font-semibold text-flixer-text">{{ t(`admin.indexer.queueNames.${queue}`) }}</span>
                <StatusPill :tone="statsFor(queue)?.paused ? 'warn' : 'good'">{{ statsFor(queue)?.paused ? t('admin.indexer.paused') : t('admin.indexer.running') }}</StatusPill>
              </div>
            </td>
            <td class="px-3 py-2.5 font-mono font-medium tabular-nums text-flixer-text">{{ statsFor(queue)?.pending ?? 0 }}</td>
            <td class="px-3 py-2.5 font-mono font-semibold tabular-nums" :class="(statsFor(queue)?.active ?? 0) > 0 ? 'text-flixer-accent' : 'text-flixer-text'">{{ statsFor(queue)?.active ?? 0 }}</td>
            <td class="px-3 py-2.5 font-mono font-medium tabular-nums text-flixer-text">{{ statsFor(queue)?.retry ?? 0 }}</td>
            <td class="px-3 py-2.5 font-mono font-semibold tabular-nums" :class="(statsFor(queue)?.archived ?? 0) > 0 ? 'text-rose-300' : 'text-flixer-muted'">{{ statsFor(queue)?.archived ?? 0 }}</td>
            <td class="px-3 py-2.5">
              <Input :model-value="workers[queue] === undefined ? '' : String(workers[queue])" type="number" min="1" :max="status?.maxConcurrency ?? 64" :aria-label="`${t('admin.indexer.workers')} ${t(`admin.indexer.queueNames.${queue}`)}`" class="h-8 w-20 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-2.5 font-mono text-xs text-flixer-text outline-none focus:border-flixer-accent/60" @input="dirty = true" @update:model-value="(v) => { workers[queue] = v === '' ? undefined : Number(v) }" />
            </td>
            <td class="px-4 py-2.5 text-right">
              <div class="inline-flex items-center gap-1.5">
                <UiButton variant="danger" size="xs" :disabled="cancelling || (statsFor(queue)?.active ?? 0) + (statsFor(queue)?.pending ?? 0) === 0 || !status?.reachable" @click="cancelRunning([queue])">{{ t('admin.indexer.cancelRunning') }}</UiButton>
                <UiButton variant="secondary" size="xs" :disabled="busyQueue === queue || !status?.reachable" @click="togglePause(queue)">{{ statsFor(queue)?.paused ? t('admin.indexer.resume') : t('admin.indexer.pause') }}</UiButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="status?.maxConcurrency" class="mt-2.5 text-xs text-flixer-muted">{{ t('admin.indexer.workersHint', { max: status.maxConcurrency }) }}</p>
  </AdminSection>
</template>
