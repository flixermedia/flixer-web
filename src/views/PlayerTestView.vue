<script setup lang="ts">
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from '@ui-sdk/vue/select'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getSamplePlaybackInfo, getStreamInfo, listSampleVideos, type PlaybackInfo, type SampleVideo, type StreamInfo } from '../api'
import VideoPlayer from '../components/player/VideoPlayer.vue'
import { catchError } from '../utils/catchError'
import { describePlaybackError } from '../composables/playbackError'

const { t } = useI18n()

const samples = ref<SampleVideo[]>([])
const selectedId = ref('')
const playback = ref<PlaybackInfo | null>(null)
const info = ref<StreamInfo | null>(null)
const loading = ref(false)
const error = ref('')

const selectedTitle = computed(() => samples.value.find((sample) => sample.id === selectedId.value)?.title ?? '')

onMounted(async () => {
  const [loadError, list] = await catchError(listSampleVideos())
  if (loadError) {
    error.value = t('player.couldNotLoadSamples')
    return
  }
  samples.value = list
  selectedId.value = samples.value.find((sample) => sample.container === 'mkv')?.id ?? samples.value[0]?.id ?? ''
  await load()
})

async function load() {
  if (!selectedId.value) return
  loading.value = true
  error.value = ''
  try {
    const [playbackError, next] = await catchError(getSamplePlaybackInfo(selectedId.value))
    if (playbackError) {
      playback.value = null
      info.value = null
      error.value = describePlaybackError(playbackError, 'playback-info').message
      return
    }
    const [streamError, streamInfo] = await catchError(getStreamInfo(next.mediaSource.streamUrl))
    if (streamError) {
      playback.value = null
      info.value = null
      error.value = describePlaybackError(streamError, 'stream-info').message
      return
    }
    info.value = streamInfo
    playback.value = next
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="min-h-screen overflow-x-hidden bg-flixer-background font-sans text-flixer-text">

    <main class="page-gutter w-full pb-16 pt-28">
      <h1 class="text-3xl font-semibold tracking-tight">{{ t('player.testTitle') }}</h1>
      <p class="mt-2 text-sm text-flixer-muted">{{ t('player.testDescription') }}</p>

      <div class="mt-6">
        <Select v-model:value="selectedId" virtual-focus :disabled="loading" @update:value="load">
          <SelectTrigger class="inline-flex h-auto min-w-72 items-center justify-between gap-2 rounded border border-flixer-border bg-flixer-surface px-3 py-2 text-sm text-flixer-text shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-50">
            <SelectValue />
            <Icon icon="lucide:chevron-down" class="size-4 shrink-0" aria-hidden="true" />
          </SelectTrigger>
          <SelectContent class="z-50 max-h-60 min-w-[var(--anchor-width)] overflow-auto rounded border border-flixer-border bg-flixer-surface p-1 text-flixer-text shadow-xl">
            <SelectItem v-for="sample in samples" :key="sample.id" :value="sample.id" class="flex cursor-default items-center justify-between gap-3 rounded px-2 py-1.5 text-sm outline-none data-highlighted:bg-white/10 data-selected:bg-white/10">
              {{ sample.title }} ({{ sample.container }})
              <SelectItemIndicator><Icon icon="lucide:check" class="size-4" aria-hidden="true" /></SelectItemIndicator>
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      <p v-if="error" class="mt-4 text-sm text-red-400" role="alert">{{ error }}</p>

      <div v-if="playback && info" class="mt-6 h-[calc(100vh-14rem)] min-h-80 w-full overflow-hidden rounded border border-flixer-border bg-black">
        <VideoPlayer :stream-url="playback.mediaSource.streamUrl" :info="info" :title="selectedTitle" />
      </div>

      <p v-if="playback" class="mt-3 text-xs text-flixer-muted">{{ t('player.testControls') }} {{ t('player.tokenExpires', { expiresAt: new Date(playback.expiresAt).toLocaleString() }) }}</p>
    </main>
  </div>
</template>
