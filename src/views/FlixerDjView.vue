<script setup lang="ts">
import {
  FlixerDjApp,
  type DjBroadcastAdapter,
  type DjLibraryAdapter,
  type DjStudioConfig,
  type DjTrack,
} from '@flixermedia/dj'
import '@flixermedia/dj/style.css'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { buildAudioBitrateUrl, getItemPlaybackInfo } from '../api'
import {
  createAdminDjSession,
  getDjConfig,
  listAdminRadioStations,
  listDjCrates,
  listDjTracks,
  pushAdminManualNowPlaying,
  type FlixerDjConfig,
} from '../api/radio'
import { resolveServerResourceUrl } from '../platform/serverConnection'

const route = useRoute()
const router = useRouter()
const stationId = computed(() => String(route.params.stationId || ''))
const initialCrateId = computed(() => (typeof route.query.crate === 'string' ? route.query.crate : ''))
const stationName = ref('Flixer DJ Studio')

const loadingConfig = ref(true)
const djConfig = ref<FlixerDjConfig | null>(null)
const accessDenied = ref(false)

onMounted(async () => {
  try {
    const cfg = await getDjConfig()
    djConfig.value = cfg
    if (!cfg.canUseDj) {
      accessDenied.value = true
      return
    }
    if (stationId.value && cfg.isAdmin) {
      try {
        const stations = await listAdminRadioStations()
        const match = stations.find((s) => s.id === stationId.value)
        if (match) {
          stationName.value = match.name
          document.title = `Flixer DJ — ${match.name}`
          return
        }
      } catch {
        // Keep fallback title
      }
    }
    document.title = 'Flixer DJ Studio'
  } catch {
    accessDenied.value = true
  } finally {
    loadingConfig.value = false
  }
})

const studioConfig = computed<DjStudioConfig | undefined>(() => djConfig.value?.settings)
const canBroadcast = computed(() => Boolean(stationId.value && djConfig.value?.canBroadcast))

const libraryAdapter: DjLibraryAdapter = {
  async listPlaylists() {
    return listDjCrates({
      stationId: stationId.value || undefined,
      crate: initialCrateId.value || undefined,
    })
  },
  async listTracks({ playlistId, search, limit = 250, offset = 0 }) {
    const res = await listDjTracks({
      crateId: playlistId || undefined,
      search: search || undefined,
      limit,
      offset,
    })
    return {
      tracks: res.tracks.map(
        (t): DjTrack => ({
          id: t.id,
          title: t.title,
          artist: t.artist,
          album: t.album,
          genre: t.genre,
          durationSeconds: t.durationSeconds,
          bpm: t.bpm,
          musicalKey: t.musicalKey,
          coverUrl: t.coverUrl ? resolveServerResourceUrl(t.coverUrl) : null,
          audioUrl: '',
        }),
      ),
      total: res.total,
    }
  },
  async resolveAudioUrl(track: DjTrack) {
    const info = await getItemPlaybackInfo(track.id)
    return resolveServerResourceUrl(info.mediaSource.streamUrl)
  },
  async resolveFallbackAudioUrl(track: DjTrack) {
    const info = await getItemPlaybackInfo(track.id)
    return resolveServerResourceUrl(buildAudioBitrateUrl(info.mediaSource.streamUrl, 320))
  },
}

const broadcastAdapter: DjBroadcastAdapter = {
  get stationId() {
    return stationId.value
  },
  get stationName() {
    return stationName.value
  },
  async startLiveSession() {
    const session = await createAdminDjSession(stationId.value)
    const resolvedHttpUrl = resolveServerResourceUrl(session.ingestWsUrl)
    const wsUrl = resolvedHttpUrl.startsWith('https://')
      ? resolvedHttpUrl.replace('https://', 'wss://')
      : resolvedHttpUrl.startsWith('http://')
        ? resolvedHttpUrl.replace('http://', 'ws://')
        : resolvedHttpUrl
    return {
      ...session,
      ingestWsUrl: wsUrl,
    }
  },
  async pushNowPlaying(payload) {
    await pushAdminManualNowPlaying(stationId.value, payload)
  },
}
</script>

<template>
  <div v-if="loadingConfig" class="flex h-screen w-full items-center justify-center bg-[#080811] text-sm text-[#8e89a6]">
    Loading Flixer DJ Studio…
  </div>
  <div
    v-else-if="accessDenied"
    class="flex h-screen w-full flex-col items-center justify-center gap-4 bg-[#080811] px-6 text-center text-[#f3f2f8]"
  >
    <div class="rounded-2xl border border-[#262336] bg-[#11101a] p-8 max-w-md space-y-3">
      <h1 class="text-lg font-bold">FlixerDJ is Disabled</h1>
      <p class="text-sm text-[#8e89a6]">
        Your server administrator has not enabled FlixerDJ for non-admin accounts.
      </p>
      <button
        type="button"
        class="mt-2 rounded-lg bg-[#7645d7] px-4 py-2 text-sm font-semibold text-white hover:brightness-110 cursor-pointer"
        @click="router.push({ name: 'home' })"
      >
        Back to Flixer
      </button>
    </div>
  </div>
  <FlixerDjApp
    v-else
    :station-name="stationName"
    :library="libraryAdapter"
    :broadcast="canBroadcast ? broadcastAdapter : undefined"
    :can-broadcast="canBroadcast"
    :initial-crate-id="initialCrateId || undefined"
    :studio-config="studioConfig"
  />
</template>
