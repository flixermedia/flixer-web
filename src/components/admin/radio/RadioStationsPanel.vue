<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listMediaLibraries, type MediaLibrary } from '../../../api'
import {
  controlAdminRadioStation,
  deleteAdminRadioStation,
  listAdminRadioStations,
  type RadioStationAdmin,
} from '../../../api/radio'
import { notify } from '../../../composables/notify'
import AdminSection from '../AdminSection.vue'
import UiButton from '../../ui/UiButton.vue'
import RadioStationEditorModal from './RadioStationEditorModal.vue'

const { t } = useI18n()

const loading = ref(true)
const actingId = ref<string | null>(null)
const stations = ref<RadioStationAdmin[]>([])
const musicLibraries = ref<MediaLibrary[]>([])
const posterVersion = ref(0)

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

async function removeStation(station: RadioStationAdmin) {
  actingId.value = station.id
  try {
    await deleteAdminRadioStation(station.id)
    notify.success(`Deleted ${station.name}`)
    await refresh()
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to delete station')
  } finally {
    actingId.value = null
  }
}

async function triggerControl(
  station: RadioStationAdmin,
  action: 'start' | 'skip' | 'dj_break' | 'skip_to_dj_cue' | 'stop',
) {
  actingId.value = station.id
  try {
    await controlAdminRadioStation(station.id, action)
    notify.success(`${station.name}: ${action.replaceAll('_', ' ')} triggered`)
    await refresh()
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Station control failed')
  } finally {
    actingId.value = null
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
                v-if="station.nowPlaying.isLive"
                class="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300"
              >
                LIVE · {{ station.nowPlaying.listenerCount }} listening
              </span>
              <span
                v-else-if="station.enabled"
                class="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300"
              >
                {{ station.pauseWhenIdle ? 'Idle (pauses at 0)' : 'Enabled (24/7)' }}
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
          <UiButton
            v-if="!station.nowPlaying.isLive && station.enabled"
            variant="secondary"
            :disabled="actingId === station.id"
            @click="triggerControl(station, 'start')"
          >
            Start
          </UiButton>
          <UiButton
            v-if="station.nowPlaying.isLive"
            variant="secondary"
            :disabled="actingId === station.id"
            @click="triggerControl(station, 'stop')"
          >
            Stop
          </UiButton>
          <UiButton variant="secondary" @click="openEdit(station)">Edit</UiButton>
          <UiButton
            variant="secondary"
            :disabled="actingId === station.id"
            @click="removeStation(station)"
          >
            Delete
          </UiButton>
        </div>
      </div>
    </div>
  </AdminSection>
</template>
