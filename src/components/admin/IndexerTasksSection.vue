<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import UiSelect from '../ui/UiSelect.vue'
import { openModal } from '@kolirt/vue-modal'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AdminSkeleton from './AdminSkeleton.vue'
import { cancelIndexerTask, clearAllFailedIndexerTasks, clearFailedIndexerTasks, INDEXER_TASK_QUEUES, INDEXER_TASK_STATES, listIndexerTasks, retryIndexerTask, type IndexerTask, type IndexerTaskQueueName, type IndexerTaskState } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import AdminSection from './AdminSection.vue'
import TaskLogsModal from './TaskLogsModal.vue'
import { confirmAction } from '../../composables/confirm'

const { t } = useI18n()

const queue = ref<IndexerTaskQueueName>('identify')
const state = ref<IndexerTaskState>('archived')
const page = ref(1)
const tasks = ref<IndexerTask[]>([])
const loading = ref(false)
const error = ref('')
const busyId = ref<string | null>(null)
const clearing = ref(false)

const PAGE_SIZE = 20

async function load() {
  loading.value = true
  try {
    const [requestError, result] = await catchError(listIndexerTasks(queue.value, state.value, page.value, PAGE_SIZE))
    if (requestError) {
      tasks.value = []
      error.value = describeRequestError(requestError, t('admin.indexer.tasksError'))
    } else {
      tasks.value = result
      error.value = ''
    }
  } finally {
    loading.value = false
  }
}

async function act(task: IndexerTask, action: 'cancel' | 'retry') {
  busyId.value = task.id
  try {
    const [error] = await catchError((action === 'cancel' ? cancelIndexerTask : retryIndexerTask)(task.queue, task.id))
    if (error) {
      notify.error(describeRequestError(error, t('admin.indexer.taskError')))
    } else {
      await load()
    }
  } finally {
    busyId.value = null
  }
}

async function clearFailed() {
  if (!(await confirmAction(t('admin.indexer.clearFailedConfirm'), { danger: true }))) return
  clearing.value = true
  try {
    const [error, n] = await catchError(clearFailedIndexerTasks(queue.value))
    if (error) {
      notify.error(describeRequestError(error, t('admin.indexer.clearFailedError')))
      await load()
    } else {
      notify.success(t('admin.indexer.clearedFailed', { n }))
      await load()
    }
  } finally {
    clearing.value = false
  }
}

async function clearAllFailed() {
  if (!(await confirmAction(t('admin.indexer.clearAllFailedConfirm'), { danger: true }))) return
  clearing.value = true
  try {
    const [error, result] = await catchError(clearAllFailedIndexerTasks())
    if (error) {
      notify.error(describeRequestError(error, t('admin.indexer.clearFailedError')))
    } else {
      await load()
      if (result.failures.length) {
        for (const failure of result.failures) {
          console.error(`[admin-indexer] Could not clear failed tasks from "${failure.queue}"`, failure.error)
        }
        notify.error(t('admin.indexer.clearedAllFailedPartial', {
          n: result.cleared,
          queues: result.failures.map(({ queue }) => queue).join(', '),
        }))
      } else {
        notify.success(t('admin.indexer.clearedAllFailed', { n: result.cleared }))
      }
    }
  } finally {
    clearing.value = false
  }
}

function canCancel(task: IndexerTask) {
  return task.state === 'pending' || task.state === 'active' || task.state === 'scheduled' || task.state === 'retry'
}

function canRetry(task: IndexerTask) {
  return task.state === 'archived' || task.state === 'scheduled' || task.state === 'retry'
}

function canViewLogs(task: IndexerTask) {
  return task.state === 'active' || task.state === 'retry' || task.state === 'archived'
}

function setQueue(value: string | null) {
  if (value !== null) queue.value = value as IndexerTaskQueueName
}

function setState(value: string | null) {
  if (value !== null) state.value = value as IndexerTaskState
}

function viewLogs(task: IndexerTask) {
  void openModal(TaskLogsModal, { props: { queue: task.queue, id: task.id, title: describeTask(task) } }).catch(() => undefined)
}

function previousPage() {
  page.value--
  void load()
}

function nextPage() {
  page.value++
  void load()
}

function describeTask(task: IndexerTask) {
  const subject = task.path || task.itemType || task.type
  return task.libraryName ? `${task.libraryName} · ${subject}` : subject
}

watch(
  [queue, state],
  () => {
    page.value = 1
    void load()
  },
  { immediate: true },
)
</script>

<template>
  <AdminSection :title="t('admin.indexer.tasksTitle')" :description="t('admin.indexer.tasksDescription')">
    <div class="mb-3 flex flex-wrap gap-3">
      <label class="flex flex-col gap-1 text-xs text-flixer-muted">
        {{ t('admin.indexer.queue') }}
        <UiSelect
          :model-value="queue"
          :aria-label="t('admin.indexer.queue')"
          :options="INDEXER_TASK_QUEUES.map((name) => ({ value: name, label: t(`admin.indexer.queueNames.${name}`) }))"
          @update:model-value="setQueue"
        />
      </label>
      <label class="flex flex-col gap-1 text-xs text-flixer-muted">
        {{ t('admin.indexer.state') }}
        <UiSelect
          :model-value="state"
          :aria-label="t('admin.indexer.state')"
          :options="INDEXER_TASK_STATES.map((name) => ({ value: name, label: t(`admin.indexer.states.${name}`) }))"
          @update:model-value="setState"
        />
      </label>
      <Button v-if="state === 'archived'" type="button" :disabled="clearing || loading || tasks.length === 0" class="self-end rounded bg-red-500/20 px-3 py-1.5 text-sm font-semibold text-red-200 transition hover:bg-red-500/30 disabled:opacity-50" @click="clearFailed">{{ t('admin.indexer.clearFailed') }}</Button>
      <Button v-if="state === 'archived'" type="button" :disabled="clearing || loading" class="self-end rounded bg-red-500/20 px-3 py-1.5 text-sm font-semibold text-red-200 transition hover:bg-red-500/30 disabled:opacity-50" @click="clearAllFailed">{{ t('admin.indexer.clearAllFailed') }}</Button>
    </div>

    <p v-if="error" role="alert" class="mb-3 text-sm text-red-300">{{ error }}</p>

    <AdminSkeleton v-if="loading && tasks.length === 0" variant="tasks" />
    <ul v-else class="flex flex-col gap-2">
      <li v-for="task in tasks" :key="task.id" class="rounded border border-flixer-border bg-flixer-background/60 p-3">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="truncate font-mono text-xs">{{ describeTask(task) }}</p>
            <p class="mt-1 text-xs text-flixer-muted">{{ task.type }} · {{ t('admin.indexer.attempts', { n: task.retried + 1, max: task.maxRetry + 1 }) }}</p>
            <p v-if="task.lastError" class="mt-1 break-words text-xs text-red-300">{{ task.lastError }}</p>
          </div>
          <div class="flex gap-2">
            <Button v-if="canViewLogs(task)" type="button" class="rounded bg-white/10 px-3 py-1 text-xs font-semibold transition hover:bg-white/15" @click="() => viewLogs(task)">{{ t('admin.indexer.viewLogs') }}</Button>
            <Button v-if="canRetry(task)" type="button" :disabled="busyId === task.id" class="rounded bg-white/10 px-3 py-1 text-xs font-semibold transition hover:bg-white/15 disabled:opacity-50" @click="act(task, 'retry')">{{ t('admin.indexer.retryTask') }}</Button>
            <Button v-if="canCancel(task)" type="button" :disabled="busyId === task.id" class="rounded bg-red-500/20 px-3 py-1 text-xs font-semibold text-red-200 transition hover:bg-red-500/30 disabled:opacity-50" @click="act(task, 'cancel')">{{ t('admin.indexer.cancelTask') }}</Button>
          </div>
        </div>
      </li>
      <li v-if="!loading && tasks.length === 0 && !error" class="rounded border border-dashed border-flixer-border p-4 text-center text-sm text-flixer-muted">{{ t('admin.indexer.noTasks') }}</li>
    </ul>

    <div v-if="page > 1 || tasks.length === PAGE_SIZE" class="mt-3 flex items-center gap-3 text-xs">
      <Button type="button" :disabled="page === 1 || loading" class="rounded bg-white/10 px-3 py-1 font-semibold transition hover:bg-white/15 disabled:opacity-50" @click="previousPage">{{ t('admin.media.previous') }}</Button>
      <Button type="button" :disabled="tasks.length < PAGE_SIZE || loading" class="rounded bg-white/10 px-3 py-1 font-semibold transition hover:bg-white/15 disabled:opacity-50" @click="nextPage">{{ t('admin.media.next') }}</Button>
    </div>
  </AdminSection>
</template>
