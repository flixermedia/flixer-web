<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { getAccessToken, listMediaLibraries, type MediaLibrary } from '../../../api'
import {
  controlAdminRadioStation,
  deleteAdminRadioStation,
  listAdminRadioStations,
  type RadioNowPlaying,
  type RadioStationAdmin,
} from '../../../api/radio'
import { notify } from '../../../composables/notify'
import AdminSection from '../AdminSection.vue'
import UiButton from '../../ui/UiButton.vue'
import RadioStationEditorModal from './RadioStationEditorModal.vue'
import RadioConnectModal from './RadioConnectModal.vue'

const { t } = useI18n()
const router = useRouter()

const loading = ref(true)
const actingId = ref<string | null>(null)
const actingAction = ref<'start' | 'stop' | 'delete' | null>(null)
const startingStations = ref<Record<string, boolean>>({})
const stationWarnings = ref<Record<string, string>>({})
const stations = ref<RadioStationAdmin[]>([])
const musicLibraries = ref<MediaLibrary[]>([])
const posterVersion = ref(0)

let ws: WebSocket | null = null
let wsReconnectTimer: ReturnType<typeof setTimeout> | undefined
let unmounted = false
const startTimeouts = new Map<string, ReturnType<typeof setTimeout>>()

function clearStartWait(stationId: string) {
  delete startingStations.value[stationId]
  const timer = startTimeouts.get(stationId)
  if (timer) {
    clearTimeout(timer)
    startTimeouts.delete(stationId)
  }
}

function applyStationState(np: RadioNowPlaying) {
  if (!np.stationId) return
  const idx = stations.value.findIndex((s) => s.id === np.stationId)
  if (idx !== -1) {
    const station = stations.value[idx]
    stations.value[idx] = { ...station, nowPlaying: np }
    if (np.isLive && startingStations.value[np.stationId]) {
      clearStartWait(np.stationId)
      delete stationWarnings.value[np.stationId]
      notify.success(`${station.name} is now playing.`)
    }
  }
}

function connectWs() {
  if (unmounted || (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING))) return
  const token = getAccessToken()
  if (!token || typeof window === 'undefined') return
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const socket = new WebSocket(`${proto}//${window.location.host}/api/radio/ws`)
  ws = socket
  socket.addEventListener('open', () => {
    socket.send(JSON.stringify({ type: 'auth', token }))
  })
  socket.addEventListener('message', (event) => {
    try {
      const msg = JSON.parse(String(event.data)) as { type?: string; data?: RadioNowPlaying | RadioNowPlaying[] }
      if (msg.type === 'now_playing' && msg.data && !Array.isArray(msg.data)) {
        applyStationState(msg.data)
      } else if (msg.type === 'stations_state' && Array.isArray(msg.data)) {
        for (const np of msg.data) applyStationState(np)
      }
    } catch {
      // Ignore malformed WS message
    }
  })
  socket.addEventListener('close', () => {
    if (ws === socket) ws = null
    if (!unmounted && !wsReconnectTimer) {
      wsReconnectTimer = setTimeout(() => {
        wsReconnectTimer = undefined
        connectWs()
      }, 3000)
    }
  })
}

async function refresh() {
  loading.value = true
  try {
    const [list, libs] = await Promise.all([listAdminRadioStations(), listMediaLibraries()])
    stations.value = list
    musicLibraries.value = libs.filter((l) => l.type === 'music' || l.type === 'mixed')
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to load radio stations')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void refresh()
  connectWs()
})

onBeforeUnmount(() => {
  unmounted = true
  if (wsReconnectTimer) clearTimeout(wsReconnectTimer)
  for (const timer of startTimeouts.values()) clearTimeout(timer)
  startTimeouts.clear()
  ws?.close()
  ws = null
})

async function openCreate() {
  const saved = await openModal<boolean>(RadioStationEditorModal, {
    group: 'default',
    props: { musicLibraries: musicLibraries.value },
  }).catch(() => false)
  if (saved) {
    posterVersion.value += 1
    await refresh()
  }
}

async function openEdit(station: RadioStationAdmin) {
  const saved = await openModal<boolean>(RadioStationEditorModal, {
    group: 'default',
    props: { station, musicLibraries: musicLibraries.value },
  }).catch(() => false)
  if (saved) {
    posterVersion.value += 1
    await refresh()
  }
}

function openConnect(station: RadioStationAdmin) {
  void openModal(RadioConnectModal, {
    group: 'default',
    props: { station },
  }).catch(() => null)
}

function openFlixerDj(station: RadioStationAdmin) {
  const resolved = router.resolve({ name: 'flixer-dj', params: { stationId: station.id } })
  window.open(resolved.href, '_blank', 'noopener')
}

async function removeStation(station: RadioStationAdmin) {
  actingId.value = station.id
  actingAction.value = 'delete'
  try {
    await deleteAdminRadioStation(station.id)
    notify.success(`Deleted ${station.name}`)
    await refresh()
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to delete station')
  } finally {
    actingId.value = null
    actingAction.value = null
  }
}

async function triggerControl(
  station: RadioStationAdmin,
  action: 'start' | 'skip' | 'dj_break' | 'skip_to_dj_cue' | 'stop',
) {
  actingId.value = station.id
  actingAction.value = action === 'stop' ? 'stop' : 'start'
  delete stationWarnings.value[station.id]
  if (action === 'start') {
    startingStations.value[station.id] = true
  }
  try {
    await controlAdminRadioStation(station.id, action)
    if (action === 'start') {
      await refresh()
      const updated = stations.value.find((s) => s.id === station.id)
      if (updated?.nowPlaying.isLive) {
        clearStartWait(station.id)
        notify.success(`${station.name} is now playing.`)
      } else {
        const existing = startTimeouts.get(station.id)
        if (existing) clearTimeout(existing)
        startTimeouts.set(
          station.id,
          setTimeout(async () => {
            startTimeouts.delete(station.id)
            if (!startingStations.value[station.id]) return
            await refresh()
            const latest = stations.value.find((s) => s.id === station.id)
            clearStartWait(station.id)
            if (latest?.nowPlaying.isLive) {
              notify.success(`${station.name} is now playing.`)
            } else {
              const msg = `${station.name} did not start — verify it has eligible tracks in its music library.`
              stationWarnings.value[station.id] = msg
              notify.error(msg)
            }
          }, 5000),
        )
      }
    } else if (action === 'stop') {
      clearStartWait(station.id)
      await refresh()
      notify.success(`${station.name} stopped.`)
    } else {
      await refresh()
      notify.success(`${station.name}: ${action.replaceAll('_', ' ')} triggered`)
    }
  } catch (error) {
    clearStartWait(station.id)
    const msg = error instanceof Error ? error.message : 'Station control failed'
    stationWarnings.value[station.id] = msg
    notify.error(msg)
  } finally {
    actingId.value = null
    actingAction.value = null
  }
}
</script>

<template>
  <AdminSection
    :title="t('admin.radio.stations.title')"
    :description="t('admin.radio.stations.description')"
    icon="lucide:radio-tower"
  >
    <div class="mb-4 flex items-center justify-between gap-3">
      <p class="text-xs text-flixer-muted">
        {{ stations.length }} station{{ stations.length === 1 ? '' : 's' }} configured
      </p>
      <div class="flex gap-2">
        <UiButton variant="secondary" :disabled="loading" @click="refresh">Refresh</UiButton>
        <UiButton variant="primary" @click="openCreate">Create Station</UiButton>
      </div>
    </div>

    <div v-if="loading" class="text-sm text-flixer-muted">Loading stations...</div>
    <div v-else-if="stations.length === 0" class="rounded-xl border border-flixer-border/70 p-6 text-center text-sm text-flixer-muted">
      No radio stations yet. Click Create Station to add one.
    </div>
    <div v-else class="space-y-3">
      <div
        v-for="station in stations"
        :key="station.id"
        class="flex flex-col gap-4 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div class="flex items-start gap-4 min-w-0">
          <img
            :src="posterVersion ? `${station.posterUrl}${station.posterUrl.includes('?') ? '&' : '?'}r=${posterVersion}` : station.posterUrl"
            :alt="station.name"
            class="h-20 w-20 shrink-0 rounded-xl object-cover border border-flixer-border/60"
          />
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h4 class="font-semibold text-flixer-text">{{ station.name }}</h4>
              <span
                v-if="station.mode === 'manual'"
                class="rounded-full bg-flixer-primary/25 border border-flixer-accent/40 px-2 py-0.5 text-[11px] font-semibold text-flixer-accent"
              >
                Manual
              </span>
              <span
                v-if="startingStations[station.id] || (actingId === station.id && actingAction === 'start')"
                class="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-200"
              >
                <span class="size-1.5 animate-pulse rounded-full bg-amber-300" />
                Starting…
              </span>
              <span
                v-else-if="station.nowPlaying.isLive"
                class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300"
              >
                <span class="size-1.5 animate-pulse rounded-full bg-emerald-400" />
                Playing · {{ station.nowPlaying.listenerCount }} listening
              </span>
              <span
                v-else-if="station.enabled"
                class="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-flixer-muted"
              >
                <span class="size-1.5 rounded-full bg-flixer-muted/60" />
                Stopped
              </span>
              <span
                v-else
                class="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-flixer-muted"
              >
                Disabled
              </span>
            </div>
            <p class="mt-0.5 text-xs text-flixer-muted truncate">
              {{ station.description || 'No description' }}
            </p>
            <p v-if="station.nowPlaying.track" class="mt-1 text-xs text-flixer-text truncate">
              Now playing: {{ station.nowPlaying.track.title }}
              <span v-if="station.nowPlaying.track.artist" class="text-flixer-muted">
                — {{ station.nowPlaying.track.artist }}
              </span>
            </p>
            <p v-if="stationWarnings[station.id]" class="mt-1 text-xs text-amber-300">
              {{ stationWarnings[station.id] }}
            </p>
            <div class="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-flixer-muted">
              <span class="rounded bg-flixer-surface px-2 py-0.5">
                {{ station.pauseWhenIdle ? 'Pauses on idle' : 'Permanent 24/7' }}
              </span>
              <span v-if="station.genres.length" class="rounded bg-flixer-surface px-2 py-0.5">
                Genres: {{ station.genres.join(', ') }}
              </span>
              <span v-if="station.artists.length" class="rounded bg-flixer-surface px-2 py-0.5">
                Artists: {{ station.artists.join(', ') }}
              </span>
              <span class="rounded bg-flixer-surface px-2 py-0.5">
                {{ station.audioBitrateKbps }} kbps · {{ station.crossfadeSeconds }}s fade
              </span>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <template v-if="station.mode === 'manual'">
            <UiButton variant="secondary" @click="openConnect(station)">Connect</UiButton>
            <UiButton variant="primary" @click="openFlixerDj(station)">FlixerDJ</UiButton>
          </template>
          <UiButton
            v-if="station.mode !== 'manual' && !station.nowPlaying.isLive && station.enabled"
            variant="secondary"
            :disabled="actingId === station.id || Boolean(startingStations[station.id])"
            @click="triggerControl(station, 'start')"
          >
            {{ startingStations[station.id] || (actingId === station.id && actingAction === 'start') ? 'Starting…' : 'Start' }}
          </UiButton>
          <UiButton
            v-if="station.nowPlaying.isLive"
            variant="secondary"
            :disabled="actingId === station.id"
            @click="triggerControl(station, 'stop')"
          >
            {{ actingId === station.id && actingAction === 'stop' ? 'Stopping…' : 'Stop' }}
          </UiButton>
          <UiButton variant="secondary" @click="openEdit(station)">Edit</UiButton>
          <UiButton
            variant="secondary"
            :disabled="actingId === station.id"
            @click="removeStation(station)"
          >
            {{ actingId === station.id && actingAction === 'delete' ? 'Deleting…' : 'Delete' }}
          </UiButton>
        </div>
      </div>
    </div>
  </AdminSection>
</template>
