<script setup lang="ts">
import UiButton from '../ui/UiButton.vue'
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
  <AdminSection :title="t('admin.indexer.tasksTitle')" :description="t('admin.indexer.tasksDescription')" icon="lucide:list-checks">
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
      <div class="flex flex-wrap gap-3">
        <label class="flex min-w-40 flex-col gap-1 text-xs font-medium text-flixer-muted">
          {{ t('admin.indexer.queue') }}
          <UiSelect
            :model-value="queue"
            :aria-label="t('admin.indexer.queue')"
            :options="INDEXER_TASK_QUEUES.map((name) => ({ value: name, label: t(`admin.indexer.queueNames.${name}`) }))"
            @update:model-value="setQueue"
          />
        </label>
        <label class="flex min-w-40 flex-col gap-1 text-xs font-medium text-flixer-muted">
          {{ t('admin.indexer.state') }}
          <UiSelect
            :model-value="state"
            :aria-label="t('admin.indexer.state')"
            :options="INDEXER_TASK_STATES.map((name) => ({ value: name, label: t(`admin.indexer.states.${name}`) }))"
            @update:model-value="setState"
          />
        </label>
      </div>

      <div v-if="state === 'archived'" class="flex flex-wrap items-center gap-2">
        <UiButton type="button" variant="danger" size="xs" :disabled="clearing || loading || tasks.length === 0" @click="clearFailed">{{ t('admin.indexer.clearFailed') }}</UiButton>
        <UiButton type="button" variant="danger" size="xs" :disabled="clearing || loading" @click="clearAllFailed">{{ t('admin.indexer.clearAllFailed') }}</UiButton>
      </div>
    </div>

    <p v-if="error" role="alert" class="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ error }}</p>

    <AdminSkeleton v-if="loading && tasks.length === 0" variant="tasks" />
    <ul v-else class="flex flex-col gap-2.5">
      <li
        v-for="task in tasks"
        :key="task.id"
        class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5 transition hover:border-flixer-accent/40"
      >
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p class="truncate font-mono text-xs font-medium text-flixer-text">{{ describeTask(task) }}</p>
            <p class="mt-1 text-xs text-flixer-muted">{{ task.type }} · {{ t('admin.indexer.attempts', { n: task.retried + 1, max: task.maxRetry + 1 }) }}</p>
            <p v-if="task.lastError" class="mt-2 break-words rounded-lg border border-red-400/20 bg-red-500/10 px-2.5 py-1.5 text-xs text-red-200">{{ task.lastError }}</p>
          </div>
          <div class="flex shrink-0 flex-wrap items-center gap-1.5">
            <UiButton v-if="canViewLogs(task)" type="button" variant="secondary" size="xs" @click="() => viewLogs(task)">{{ t('admin.indexer.viewLogs') }}</UiButton>
            <UiButton v-if="canRetry(task)" type="button" variant="secondary" size="xs" :disabled="busyId === task.id" @click="act(task, 'retry')">{{ t('admin.indexer.retryTask') }}</UiButton>
            <UiButton v-if="canCancel(task)" type="button" variant="danger" size="xs" :disabled="busyId === task.id" @click="act(task, 'cancel')">{{ t('admin.indexer.cancelTask') }}</UiButton>
          </div>
        </div>
      </li>
      <li v-if="!loading && tasks.length === 0 && !error" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('admin.indexer.noTasks') }}</li>
    </ul>

    <div v-if="page > 1 || tasks.length === PAGE_SIZE" class="mt-4 flex items-center gap-2 text-xs">
      <UiButton type="button" variant="secondary" size="xs" :disabled="page === 1 || loading" @click="previousPage">{{ t('admin.media.previous') }}</UiButton>
      <UiButton type="button" variant="secondary" size="xs" :disabled="tasks.length < PAGE_SIZE || loading" @click="nextPage">{{ t('admin.media.next') }}</UiButton>
    </div>
  </AdminSection>
</template>
