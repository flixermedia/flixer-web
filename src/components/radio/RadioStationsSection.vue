<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, onMounted } from 'vue'
import { useAudioPlayer } from '../../composables/useAudioPlayer'
import { useRadioPlayerStore } from '../../stores/radioPlayer'
import type { RadioStationSummary } from '../../api/radio'

const props = withDefaults(
  defineProps<{
    query?: string
    title?: string
    gutter?: boolean
  }>(),
  {
    query: '',
    title: 'Radio Stations',
    gutter: true,
  },
)

const radio = useRadioPlayerStore()
const audioPlayer = useAudioPlayer()

onMounted(() => {
  void radio.refreshStatus()
  radio.connectWs()
})

const filteredStations = computed(() => {
  const running = radio.stations.filter((station) => station.nowPlaying.isLive)
  const q = props.query.trim().toLowerCase()
  if (!q) return running
  return running.filter((station) => {
    const haystack = [
      station.name,
      station.description,
      ...station.genres,
      ...station.artists,
      station.nowPlaying.track?.title ?? '',
      station.nowPlaying.track?.artist ?? '',
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })
})

function isStationPlaying(station: RadioStationSummary): boolean {
  return (
    radio.activeStationId === station.id &&
    (radio.isPlaying || radio.isConnecting)
  )
}

async function handleStationClick(station: RadioStationSummary) {
  if (isStationPlaying(station)) {
    radio.stop()
    return
  }
  audioPlayer.stop()
  await radio.tuneIn(station.id)
}
</script>

<template>
  <section
    v-if="filteredStations.length > 0"
    :class="gutter ? 'page-gutter' : ''"
    aria-label="Radio Stations"
  >
    <div class="mb-3 flex items-center justify-between gap-3">
      <div class="flex items-center gap-2.5">
        <h2
          class="font-semibold tracking-tight text-flixer-text"
          :class="gutter ? 'text-xl text-white sm:text-2xl' : 'text-lg'"
        >
          {{ title }}
        </h2>
        <span
          v-if="!gutter"
          class="rounded border border-flixer-border/80 bg-flixer-surface px-2 py-0.5 text-xs font-medium tabular-nums text-flixer-muted"
        >
          {{ filteredStations.length }}
        </span>
      </div>
    </div>

    <ul
      data-tv-row
      class="flex gap-4 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <li
        v-for="station in filteredStations"
        :key="station.id"
        class="w-40 shrink-0 sm:w-44"
      >
        <button
          type="button"
          class="group flex w-full flex-col rounded text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent"
          @click="handleStationClick(station)"
        >
          <div
            class="relative aspect-square w-full overflow-hidden rounded border bg-flixer-surface transition duration-200"
            :class="
              isStationPlaying(station)
                ? 'border-flixer-accent ring-2 ring-flixer-accent/40'
                : 'border-flixer-border group-hover:border-white/30'
            "
          >
            <img
              :src="station.posterUrl"
              :alt="station.name"
              class="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
              loading="lazy"
            />
            <div
              class="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20"
            />
            <div class="absolute top-2 left-2 flex items-center gap-1.5">
              <span
                v-if="station.nowPlaying.isLive"
                class="inline-flex items-center gap-1 rounded border border-emerald-400/30 bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 backdrop-blur-sm"
              >
                <span class="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                LIVE
              </span>
              <span
                v-else
                class="inline-flex items-center rounded border border-white/15 bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white/85 backdrop-blur-sm"
              >
                {{ station.pauseWhenIdle ? 'On Demand' : '24/7' }}
              </span>
            </div>
            <div
              class="absolute bottom-2 right-2 grid size-9 place-items-center rounded-full shadow-lg transition duration-200"
              :class="
                isStationPlaying(station)
                  ? 'scale-100 opacity-100 bg-flixer-primary text-white'
                  : 'scale-90 opacity-0 bg-white text-black group-hover:scale-100 group-hover:opacity-100'
              "
            >
              <Icon
                v-if="isStationPlaying(station)"
                icon="lucide:pause"
                class="size-4 fill-current"
                aria-hidden="true"
              />
              <Icon
                v-else
                icon="lucide:play"
                class="size-4 fill-current"
                aria-hidden="true"
              />
            </div>
          </div>

          <p class="mt-2 w-full truncate text-sm font-medium text-flixer-text">
            {{ station.name }}
          </p>
          <p class="w-full truncate text-xs text-flixer-muted">
            <template v-if="station.nowPlaying.track">
              {{ station.nowPlaying.track.title }}
              <span v-if="station.nowPlaying.track.artist">
                · {{ station.nowPlaying.track.artist }}
              </span>
            </template>
            <template v-else>
              {{ station.description || (station.genres.length ? station.genres.join(' · ') : 'Live Radio') }}
            </template>
          </p>
        </button>
      </li>
    </ul>
  </section>
</template>
