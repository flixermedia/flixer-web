<script setup lang="ts">
import { Input } from '@ui-sdk/vue/input'
import { onMounted, onUnmounted, reactive, ref } from 'vue'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'
import { useI18n } from 'vue-i18n'
import { listAdminScheduledTasks, runAdminScheduledTask, saveAdminScheduledTaskSchedule, stopAdminScheduledTask, type AdminScheduledTask, type AdminScheduledTaskState } from '../../api'
import { describeRequestError } from '../../composables/useProfile'
import { parseTaskSchedule, taskScheduleCron, type ScheduleFrequency, type TaskScheduleDraft } from './taskSchedule'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'
import StatusPill from './StatusPill.vue'

const { t } = useI18n()
const tasks = ref<AdminScheduledTask[]>([])
const drafts = reactive<Record<string, { enabled: boolean; cron: string }>>({})
const scheduleDrafts = reactive<Record<string, TaskScheduleDraft>>({})
const dirty = new Set<string>()
const loading = ref(true)
const refreshing = ref(false)
const loadError = ref('')
const actionError = ref('')
const busyId = ref<string | null>(null)
const savingId = ref<string | null>(null)
let refreshTimer: ReturnType<typeof setInterval> | undefined

const stateTone: Record<AdminScheduledTaskState, 'good' | 'accent' | 'bad' | 'neutral'> = {
  running: 'good',
  queued: 'accent',
  completed: 'good',
  failed: 'bad',
  cancelled: 'neutral',
  never: 'neutral',
}
const stateKeys: Record<AdminScheduledTaskState, string> = {
  running: 'admin.tasks.runningIndeterminate',
  queued: 'admin.tasks.queued',
  completed: 'admin.tasks.completed',
  failed: 'admin.tasks.failed',
  cancelled: 'admin.tasks.cancelled',
  never: 'admin.tasks.neverRun',
}
const categoryKeys: Record<string, string> = {
  Library: 'admin.tasks.libraryCategory',
  Maintenance: 'admin.tasks.maintenanceCategory',
  Guide: 'admin.tasks.guideCategory',
}
const categoryIcons: Record<string, string> = {
  Library: 'lucide:folder-heart',
  Maintenance: 'lucide:wrench',
  Guide: 'lucide:tv',
}

async function loadTasks() {
  if (refreshing.value) return
  refreshing.value = true
  loading.value = true
  try {
    tasks.value = await listAdminScheduledTasks()
    for (const task of tasks.value) {
      if (!dirty.has(task.id)) {
        drafts[task.id] = { enabled: task.enabled, cron: task.cron }
        scheduleDrafts[task.id] = parseTaskSchedule(task.cron)
      }
    }
    loadError.value = ''
  } catch (error) {
    loadError.value = describeRequestError(error, t('admin.tasks.loadFailed'))
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function isDirty(task: AdminScheduledTask) {
  const draft = drafts[task.id]
  return !!draft && (draft.enabled !== task.enabled || draft.cron !== task.cron)
}

function updateDraft(task: AdminScheduledTask) {
  dirty.add(task.id)
}

function updateSchedule(task: AdminScheduledTask) {
  drafts[task.id].cron = taskScheduleCron(scheduleDrafts[task.id])
  updateDraft(task)
}

function changeFrequency(task: AdminScheduledTask, frequency: ScheduleFrequency) {
  const schedule = scheduleDrafts[task.id]
  schedule.customCron = taskScheduleCron(schedule)
  schedule.frequency = frequency
  updateSchedule(task)
}

async function saveSchedule(task: AdminScheduledTask) {
  const draft = drafts[task.id]
  if (!draft || !isDirty(task)) return
  const changes = { enabled: draft.enabled, cron: draft.cron }
  savingId.value = task.id
  actionError.value = ''
  try {
    await saveAdminScheduledTaskSchedule(task.id, changes)
    if (draft.enabled === changes.enabled && draft.cron === changes.cron) dirty.delete(task.id)
    task.enabled = changes.enabled
    task.cron = changes.cron
    void loadTasks()
  } catch (error) {
    actionError.value = describeRequestError(error, t('admin.tasks.scheduleFailed'))
  } finally {
    savingId.value = null
  }
}

async function runTask(task: AdminScheduledTask) {
  busyId.value = task.id
  actionError.value = ''
  try {
    await runAdminScheduledTask(task.id)
    await loadTasks()
  } catch (error) {
    actionError.value = describeRequestError(error, t('admin.tasks.runFailed'))
  } finally {
    busyId.value = null
  }
}

async function stopTask(task: AdminScheduledTask) {
  busyId.value = task.id
  actionError.value = ''
  try {
    await stopAdminScheduledTask(task.id)
    await loadTasks()
  } catch (error) {
    actionError.value = describeRequestError(error, t('admin.tasks.stopFailed'))
  } finally {
    busyId.value = null
  }
}

function formatLastRun(value: string | null) {
  if (!value) return t('admin.tasks.neverRun')
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

onMounted(() => {
  void loadTasks()
  refreshTimer = setInterval(() => void loadTasks(), 5_000)
})

onUnmounted(() => {
  if (refreshTimer) clearInterval(refreshTimer)
})
</script>

<template>
  <AdminSection :title="t('admin.tasks.title')" :description="t('admin.tasks.description')" icon="lucide:clock">
    <p v-if="loadError" role="alert" class="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ loadError }}</p>
    <p v-if="actionError" role="alert" class="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ actionError }}</p>
    <ul class="flex flex-col gap-3.5">
      <li
        v-for="task in tasks"
        :key="task.id"
        class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 transition hover:border-flixer-accent/40 sm:p-5"
      >
        <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div class="flex min-w-0 items-start gap-3">
            <span class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-flixer-primary/15 text-flixer-accent ring-1 ring-flixer-accent/20">
              <Icon :icon="categoryIcons[task.category] ?? 'lucide:clock'" class="size-4" aria-hidden="true" />
            </span>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-sm font-semibold tracking-tight text-flixer-text sm:text-[15px]">{{ task.name }}</h3>
                <StatusPill tone="accent">{{ categoryKeys[task.category] ? t(categoryKeys[task.category]) : task.category }}</StatusPill>
              </div>
              <p class="mt-1 max-w-2xl text-xs leading-5 text-flixer-muted">{{ task.description }}</p>
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-2 self-start">
            <StatusPill :tone="stateTone[task.state]">
              {{ task.state === 'running' && task.progress !== undefined ? t('admin.tasks.running', { progress: task.progress }) : t(stateKeys[task.state]) }}
            </StatusPill>
            <UiButton v-if="task.state === 'running' || task.state === 'queued'" type="button" variant="danger" size="xs" :disabled="busyId === task.id" @click="stopTask(task)">{{ t('admin.tasks.stop') }}</UiButton>
            <UiButton v-else type="button" variant="secondary" size="xs" :disabled="busyId === task.id" @click="runTask(task)">{{ t('admin.tasks.runNow') }}</UiButton>
          </div>
        </div>

        <div v-if="task.state === 'running' && task.progress !== undefined" class="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div class="h-full rounded-full bg-linear-to-r from-flixer-primary to-flixer-cyan transition-all" :style="{ width: `${task.progress}%` }"></div>
        </div>

        <div class="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-flixer-border/50 bg-flixer-surface/50 px-3 py-2.5">
          <UiSelect
            :model-value="scheduleDrafts[task.id].frequency"
            :aria-label="t('admin.tasks.frequency')"
            :options="[
              { value: 'hourly', label: t('admin.tasks.hourly') },
              { value: 'daily', label: t('admin.tasks.daily') },
              { value: 'weekly', label: t('admin.tasks.weekly') },
              { value: 'monthly', label: t('admin.tasks.monthly') },
              { value: 'custom', label: t('admin.tasks.custom') },
            ]"
            @update:model-value="changeFrequency(task, $event as ScheduleFrequency)"
          />
          <UiSelect
            v-if="scheduleDrafts[task.id].frequency === 'hourly'"
            :model-value="String(scheduleDrafts[task.id].intervalHours)"
            :aria-label="t('admin.tasks.everyHours')"
            :options="[1, 2, 3, 4, 6, 8, 12].map((hours) => ({ value: String(hours), label: t('admin.tasks.everyNHours', { count: hours }) }))"
            @update:model-value="(v) => { scheduleDrafts[task.id].intervalHours = Number(v); updateSchedule(task) }"
          />
          <UiSelect
            v-if="scheduleDrafts[task.id].frequency === 'weekly'"
            :model-value="String(scheduleDrafts[task.id].dayOfWeek)"
            :aria-label="t('admin.tasks.dayOfWeek')"
            :options="Array.from({ length: 7 }, (_, i) => ({ value: String(i), label: new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(new Date(Date.UTC(2024, 0, i + 7))) }))"
            @update:model-value="(v) => { scheduleDrafts[task.id].dayOfWeek = Number(v); updateSchedule(task) }"
          />
          <UiSelect
            v-if="scheduleDrafts[task.id].frequency === 'monthly'"
            :model-value="String(scheduleDrafts[task.id].dayOfMonth)"
            :aria-label="t('admin.tasks.dayOfMonth')"
            :options="Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))"
            @update:model-value="(v) => { scheduleDrafts[task.id].dayOfMonth = Number(v); updateSchedule(task) }"
          />
          <Input v-if="scheduleDrafts[task.id].frequency !== 'hourly' && scheduleDrafts[task.id].frequency !== 'custom'" v-model="scheduleDrafts[task.id].time" type="time" :aria-label="t('admin.tasks.timeUtc')" :title="t('admin.tasks.timeUtc')" class="h-9 rounded-lg border border-flixer-border/80 bg-flixer-background/70 px-2.5 font-mono text-xs text-flixer-text focus-visible:outline-2 focus-visible:outline-flixer-accent" @update:model-value="updateSchedule(task)" />
          <Input v-if="scheduleDrafts[task.id].frequency === 'custom'" v-model="scheduleDrafts[task.id].customCron" type="text" maxlength="128" :aria-label="t('admin.tasks.cron')" :title="t('admin.tasks.cronHint')" class="h-9 w-40 rounded-lg border border-flixer-border/80 bg-flixer-background/70 px-2.5 font-mono text-xs text-flixer-text focus-visible:outline-2 focus-visible:outline-flixer-accent" @update:model-value="updateSchedule(task)" />
          <span class="text-[11px] font-medium text-flixer-muted">UTC</span>
          <UiButton type="button" variant="primary" size="xs" :disabled="!isDirty(task) || savingId === task.id" @click="saveSchedule(task)">{{ savingId === task.id ? t('admin.tasks.saving') : t('admin.tasks.saveSchedule') }}</UiButton>
          <AdminToggle v-model="drafts[task.id].enabled" :label="t('admin.tasks.enabled')" compact class="ml-auto shrink-0" @update:model-value="updateDraft(task)" />
        </div>

        <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <p class="text-flixer-muted">
            {{ t('admin.tasks.lastRun') }} <span class="ml-1 font-mono font-medium text-flixer-text">{{ formatLastRun(task.lastRunAt) }}</span>
          </p>
          <p v-if="task.lastError" role="status" class="w-full break-words rounded-lg border border-red-400/20 bg-red-500/10 px-2.5 py-1.5 text-xs text-red-200">{{ t('admin.tasks.lastError') }}: {{ task.lastError }}</p>
        </div>
      </li>
      <li v-if="loading && tasks.length === 0" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-5 text-xs text-flixer-muted">{{ t('admin.tasks.loading') }}</li>
      <li v-else-if="!loading && tasks.length === 0 && !loadError" class="rounded-xl border border-dashed border-flixer-border/70 p-8 text-center text-xs text-flixer-muted">{{ t('admin.tasks.empty') }}</li>
    </ul>
  </AdminSection>
</template>
