<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useLiveTopic } from '../../composables/useLive'
import { useI18n } from 'vue-i18n'
import AdminSection from './AdminSection.vue'
import AdminSkeleton from './AdminSkeleton.vue'
import StatusPill from './StatusPill.vue'
import { cancelStreamSession, listStreamSessions, type StreamSession, type StreamSessionList } from '../../api'
import { confirmAction } from '../../composables/confirm'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'

const { t } = useI18n()

const data = ref<StreamSessionList | null>(null)
const loadError = ref('')
const cancellingId = ref<string | null>(null)
const expandedId = ref<string | null>(null)
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
let loading = false

const sessions = computed(() => data.value?.sessions ?? [])

const modeKeys: Record<string, string> = {
  DirectPlay: 'admin.streams.directPlay',
  DirectStream: 'admin.streams.remux',
  Transcode: 'admin.streams.transcode',
}

async function load() {
  if (loading) return
  loading = true
  try {
    const [error, result] = await catchError(listStreamSessions())
    if (error) {
      loadError.value = describeRequestError(error, t('admin.streams.loadError'))
    } else {
      data.value = result
      loadError.value = ''
    }
  } finally {
    now.value = Date.now()
    loading = false
  }
}

async function cancel(session: StreamSession) {
  const who = session.user?.displayName ?? t('admin.streams.thisViewer')
  if (!(await confirmAction(t('admin.streams.confirmCancel', { file: session.file, name: who }), { danger: true }))) return
  cancellingId.value = session.id
  try {
    const [error] = await catchError(cancelStreamSession(session.id))
    if (error) {
      notify.error(describeRequestError(error, t('admin.streams.cancelError')))
    } else {
      notify.success(t('admin.streams.cancelSuccess'))
    }
  } finally {
    cancellingId.value = null
    await load()
  }
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}

function formatClock(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

function elapsed(from: string) {
  return formatClock((now.value - new Date(from).getTime()) / 1000)
}

function quality(session: StreamSession) {
  const target = session.height || session.source.height
  return target ? `${target}p` : t('admin.streams.original')
}

const live = useLiveTopic<StreamSessionList>('streams')
watch(live.data, (value) => {
  if (!value) return
  data.value = value
  loadError.value = ''
  now.value = Date.now()
})

onMounted(() => {
  void load()
  // Only advances the elapsed clock; data arrives over the WebSocket.
  timer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <AdminSection :title="t('admin.streams.title')" :description="t('admin.streams.description')" icon="lucide:radio" class="h-full">
    <template #actions>
      <StatusPill v-if="data" :tone="data.activeTranscodes > 0 ? 'accent' : 'neutral'" class="font-mono tabular-nums" aria-live="polite">
        {{ data.maxTranscodes > 0 ? t('admin.streams.slotUsage', { active: data.activeTranscodes, max: data.maxTranscodes }) : t('admin.streams.slotUsageUnlimited', { active: data.activeTranscodes }) }}
      </StatusPill>
    </template>

    <p v-if="loadError" class="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-200" role="alert">{{ loadError }}</p>
    <AdminSkeleton v-else-if="!data" variant="cards" />
    <p v-else-if="!data.transcodingAvailable" class="rounded-lg border border-dashed border-flixer-border/70 p-4 text-center text-xs text-flixer-muted">{{ t('admin.streams.ffmpegUnavailable') }}</p>
    <p v-else-if="sessions.length === 0" class="rounded-lg border border-dashed border-flixer-border/70 p-4 text-center text-xs text-flixer-muted">{{ t('admin.streams.noSessions') }}</p>

    <ul v-else class="flex flex-col gap-2.5">
      <li v-for="session in sessions" :key="session.id" class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 p-3.5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="truncate text-sm font-semibold text-flixer-text" :title="session.file">{{ session.file }}</p>
            <p class="mt-0.5 text-xs text-flixer-muted">
              {{ session.user?.displayName ?? t('admin.streams.unknownUser') }}
              <span v-if="session.user"> ({{ session.user.username }})</span>
              · {{ session.remoteAddr || t('admin.streams.unknownAddress') }}
            </p>
          </div>
          <div class="flex items-center gap-2">
            <StatusPill :tone="session.running ? 'good' : 'neutral'">{{ session.running ? t('admin.streams.encoding') : t('admin.streams.idle') }}</StatusPill>
            <Button type="button" class="rounded-lg bg-red-500/20 px-3 py-1 text-xs font-semibold text-red-200 transition hover:bg-red-500/30 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent" :disabled="cancellingId === session.id" @click="cancel(session)">
              {{ cancellingId === session.id ? t('admin.streams.cancelling') : t('admin.streams.cancelStream') }}
            </Button>
          </div>
        </div>

        <dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
          <div>
            <dt class="text-flixer-muted">{{ t('admin.streams.method') }}</dt>
            <dd class="font-medium text-flixer-text">{{ t(modeKeys[session.mode] ?? session.mode) }} · {{ session.delivery === 'hls' ? t('admin.streams.hls') : t('admin.streams.mp4Webm') }}</dd>
          </div>
          <div>
            <dt class="text-flixer-muted">{{ t('admin.streams.quality') }}</dt>
            <dd class="font-mono font-medium tabular-nums text-flixer-text">{{ quality(session) }}</dd>
          </div>
          <div>
            <dt class="text-flixer-muted">{{ t('admin.streams.position') }}</dt>
            <dd class="font-mono font-medium tabular-nums text-flixer-text">{{ formatClock(session.positionSeconds) }} / {{ formatClock(session.source.durationSeconds) }}</dd>
          </div>
          <div>
            <dt class="text-flixer-muted">{{ t('admin.streams.runningFor') }}</dt>
            <dd class="font-mono font-medium tabular-nums text-flixer-text">{{ elapsed(session.startedAt) }}</dd>
          </div>
          <div>
            <dt class="text-flixer-muted">{{ t('admin.streams.sent') }}</dt>
            <dd class="font-mono font-medium tabular-nums text-flixer-text">{{ formatBytes(session.bytesSent) }}</dd>
          </div>
          <div>
            <dt class="text-flixer-muted">{{ t('admin.streams.source') }}</dt>
            <dd class="font-mono font-medium tabular-nums text-flixer-text">{{ session.source.videoCodec }} {{ session.source.width }}×{{ session.source.height }}</dd>
          </div>
        </dl>

        <Button type="button" class="mt-3 text-xs font-medium text-flixer-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-flixer-accent" :aria-expanded="expandedId === session.id" @click="expandedId = expandedId === session.id ? null : session.id">
          {{ expandedId === session.id ? t('admin.streams.hideDetails') : t('admin.streams.showDetails') }}
        </Button>
        <dl v-if="expandedId === session.id" class="mt-2.5 divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 text-xs">
          <div class="flex items-center justify-between gap-4 py-1.5">
            <dt class="text-flixer-muted">{{ t('admin.streams.sessionId') }}</dt>
            <dd class="break-all text-right font-mono text-flixer-text">{{ session.id }}</dd>
          </div>
          <div class="flex items-center justify-between gap-4 py-1.5">
            <dt class="text-flixer-muted">{{ t('admin.streams.ffmpegPid') }}</dt>
            <dd class="font-mono tabular-nums text-flixer-text">{{ session.pid ?? t('admin.streams.noPid') }}</dd>
          </div>
          <div class="flex items-center justify-between gap-4 py-1.5">
            <dt class="text-flixer-muted">{{ t('admin.streams.audioCodec') }}</dt>
            <dd class="text-flixer-text">{{ session.source.audioCodec ?? t('admin.streams.none') }}</dd>
          </div>
          <div class="flex items-center justify-between gap-4 py-1.5">
            <dt class="text-flixer-muted">{{ t('admin.streams.lastActivity') }}</dt>
            <dd class="font-mono tabular-nums text-flixer-text">{{ new Date(session.lastActivityAt).toLocaleTimeString() }}</dd>
          </div>
          <div class="flex items-center justify-between gap-4 py-1.5">
            <dt class="text-flixer-muted">{{ t('admin.streams.client') }}</dt>
            <dd class="break-all text-right text-flixer-text">{{ session.userAgent || t('admin.streams.unknown') }}</dd>
          </div>
        </dl>
      </li>
    </ul>
  </AdminSection>
</template>
