<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listSettings, updateSetting } from '../../../api'
import {
  clearRadioCache,
  controlAdminRadioStation,
  deleteRadioCacheEntry,
  fetchRadioCacheAudio,
  getAdminRadioStatus,
  listAdminRadioStations,
  listRadioCache,
  pruneRadioCache,
  type RadioAdminStatusResponse,
  type RadioCachedPhrase,
  type RadioStationAdmin,
} from '../../../api/radio'
import { notify } from '../../../composables/notify'
import AdminSection from '../AdminSection.vue'
import AdminToggle from '../AdminToggle.vue'
import UiButton from '../../ui/UiButton.vue'
import UiInputSelect from '../../ui/UiInputSelect.vue'
import UiSelect from '../../ui/UiSelect.vue'

const { t } = useI18n()

const loading = ref(true)
const actingStationId = ref<string | null>(null)
const status = ref<RadioAdminStatusResponse | null>(null)
const stations = ref<RadioStationAdmin[]>([])
const liveStationsCount = computed(() => stations.value.filter((s) => s.nowPlaying.isLive).length)
const totalListenersCount = computed(() => stations.value.reduce((acc, s) => acc + s.nowPlaying.listenerCount, 0))
const phrases = ref<RadioCachedPhrase[]>([])
const total = ref(0)
const filterType = ref('all')
const filterVoice = ref('all')
const reusedOnly = ref(false)
const sortOption = ref('lastUsedAt:desc')
const search = ref('')
const availableVoices = ref<string[]>([])
const page = ref(1)
const pageSize = 15
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))

const advancedOpen = ref(false)
const savingPolicy = ref(false)
const pruning = ref(false)
const autoPruneEnabled = ref(true)
const maxCacheValue = ref(500)
const maxCacheUnit = ref<'MB' | 'GB'>('MB')
const autoDeleteDays = ref(30)

const cacheUnitOptions = [
  { value: 'MB', label: 'MB' },
  { value: 'GB', label: 'GB' },
]

function formatDiskBytes(bytes: number | undefined): string {
  const b = bytes ?? 0
  if (b >= 1024 * 1024 * 1024) return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`
  return `${(b / (1024 * 1024)).toFixed(1)} MB`
}

const filterTypeOptions = [
  { value: 'all', label: 'All Slot Types' },
  { value: 'station_opener', label: 'Station Opener' },
  { value: 'track_outro', label: 'Track Outro' },
  { value: 'bridge', label: 'Transition Bridge' },
  { value: 'track_intro', label: 'Track Intro' },
  { value: 'station_closer', label: 'Station Closer' },
]

const filterVoiceOptions = computed(() => [
  { value: 'all', label: 'All Voices' },
  ...availableVoices.value.map((v) => ({ value: v, label: v })),
])

const sortOptionList = [
  { value: 'lastUsedAt:desc', label: 'Sort: Most Recently Used' },
  { value: 'useCount:desc', label: 'Sort: Most Used' },
  { value: 'useCount:asc', label: 'Sort: Least Used' },
  { value: 'savedChars:desc', label: 'Sort: Most Chars Saved' },
  { value: 'durationMs:desc', label: 'Sort: Longest Duration' },
  { value: 'createdAt:desc', label: 'Sort: Newest Created' },
]

async function refresh() {
  loading.value = true
  try {
    const [sortBy, sortDir] = sortOption.value.split(':')
    const [st, stationList, cache, settings] = await Promise.all([
      getAdminRadioStatus(),
      listAdminRadioStations(),
      listRadioCache({
        phraseType: filterType.value,
        voiceId: filterVoice.value,
        reusedOnly: reusedOnly.value,
        sortBy,
        sortDir,
        search: search.value,
        limit: pageSize,
        offset: (page.value - 1) * pageSize,
      }),
      listSettings(),
    ])
    status.value = st
    stations.value = stationList
    phrases.value = cache.items
    total.value = cache.total
    availableVoices.value = cache.voices ?? []

    const map = new Map(settings.map((s) => [s.key, s.value]))
    autoPruneEnabled.value = map.get('radio_cache_auto_prune_enabled') !== false
    const maxMb = typeof map.get('radio_cache_max_size_mb') === 'number' ? (map.get('radio_cache_max_size_mb') as number) : 500
    if (maxMb > 0 && maxMb % 1024 === 0) {
      maxCacheUnit.value = 'GB'
      maxCacheValue.value = maxMb / 1024
    } else {
      maxCacheUnit.value = 'MB'
      maxCacheValue.value = maxMb
    }
    if (typeof map.get('radio_cache_auto_delete_days') === 'number') {
      autoDeleteDays.value = map.get('radio_cache_auto_delete_days') as number
    }
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to load Flixer Radio status')
  } finally {
    loading.value = false
  }
}

function applyFilter() {
  page.value = 1
  void refresh()
}

function goToPage(nextPage: number) {
  page.value = Math.min(totalPages.value, Math.max(1, nextPage))
  void refresh()
}

onMounted(refresh)

async function runStationControl(station: RadioStationAdmin, action: 'skip' | 'dj_break') {
  actingStationId.value = station.id
  try {
    await controlAdminRadioStation(station.id, action)
    notify.success(`${station.name}: ${action === 'skip' ? 'Skipped track' : 'Triggered DJ break'}`)
    setTimeout(refresh, 400)
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Station control failed')
  } finally {
    actingStationId.value = null
  }
}

async function previewPhrase(id: string) {
  try {
    const blob = await fetchRadioCacheAudio(id)
    const url = URL.createObjectURL(blob)
    const audio = new Audio(url)
    audio.onended = () => URL.revokeObjectURL(url)
    await audio.play()
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Unable to play cached phrase')
  }
}

async function removePhrase(id: string) {
  try {
    await deleteRadioCacheEntry(id)
    phrases.value = phrases.value.filter((p) => p.id !== id)
    total.value = Math.max(0, total.value - 1)
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to delete cached phrase')
  }
}

async function wipeCache() {
  try {
    await clearRadioCache()
    phrases.value = []
    total.value = 0
    notify.success('Cleared all cached phrases.')
    await refresh()
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to clear cache')
  }
}

async function saveCachePolicy() {
  savingPolicy.value = true
  try {
    const raw = Math.max(0, Number(maxCacheValue.value) || 0)
    const maxMb = Math.min(102400, Math.round(maxCacheUnit.value === 'GB' ? raw * 1024 : raw))
    const days = Math.min(3650, Math.max(0, Math.round(Number(autoDeleteDays.value) || 0)))
    await Promise.all([
      updateSetting('radio_cache_auto_prune_enabled', autoPruneEnabled.value),
      updateSetting('radio_cache_max_size_mb', maxMb),
      updateSetting('radio_cache_auto_delete_days', days),
    ])
    notify.success('Advanced cache settings saved.')
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to save cache settings')
  } finally {
    savingPolicy.value = false
  }
}

async function pruneNow() {
  pruning.value = true
  try {
    const res = await pruneRadioCache()
    notify.success(`Pruned ${res.removedCount} cached phrase${res.removedCount === 1 ? '' : 's'}.`)
    await refresh()
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to prune cache')
  } finally {
    pruning.value = false
  }
}
</script>

<template>
  <div class="space-y-6">
    <AdminSection :title="t('admin.radio.monitor.title')" :description="t('admin.radio.monitor.description')" icon="lucide:activity">
      <template #actions>
        <UiButton variant="secondary" @click="refresh">Refresh</UiButton>
      </template>

      <div v-if="status" class="grid gap-4 sm:grid-cols-4">
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3">
          <p class="text-xs text-flixer-muted">Live Stations</p>
          <p class="mt-1 text-base font-semibold text-flixer-text">{{ liveStationsCount }} / {{ stations.length }}</p>
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3">
          <p class="text-xs text-flixer-muted">Active Listeners</p>
          <p class="mt-1 text-base font-semibold text-flixer-text">{{ totalListenersCount }}</p>
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3">
          <p class="text-xs text-flixer-muted">Cached Phrases</p>
          <p class="mt-1 text-base font-semibold text-flixer-text">{{ status.cacheStats.totalPhrases }} ({{ status.cacheStats.totalUses }} plays)</p>
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3">
          <p class="text-xs text-flixer-muted">Cache Reuse</p>
          <p class="mt-1 text-base font-semibold text-flixer-primary">
            {{ status.cacheStats.reuseRatePercent ?? 0 }}% · {{ status.cacheStats.savedChars.toLocaleString() }} chars saved
          </p>
        </div>
      </div>

      <div v-if="stations.some((s) => s.nowPlaying.isLive)" class="mt-4 space-y-2">
        <div
          v-for="st in stations.filter((s) => s.nowPlaying.isLive)"
          :key="st.id"
          class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-flixer-border/60 bg-flixer-background/30 p-3 text-sm"
        >
          <div>
            <span class="font-semibold text-flixer-text">{{ st.name }}:</span>
            <span class="ml-1 text-flixer-text">
              {{ st.nowPlaying.track ? `${st.nowPlaying.track.artist || 'Unknown Artist'} — ${st.nowPlaying.track.title}` : 'Starting...' }}
            </span>
            <span v-if="st.nowPlaying.djSpeaking" class="ml-2 rounded bg-flixer-primary/20 px-2 py-0.5 text-xs font-medium text-flixer-primary">DJ Speaking</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs text-flixer-muted">{{ st.nowPlaying.listenerCount }} listening</span>
            <UiButton
              variant="secondary"
              size="sm"
              :disabled="actingStationId === st.id"
              @click="runStationControl(st, 'skip')"
            >
              Skip Track
            </UiButton>
            <UiButton
              variant="secondary"
              size="sm"
              :disabled="actingStationId === st.id"
              @click="runStationControl(st, 'dj_break')"
            >
              Trigger DJ Break
            </UiButton>
          </div>
        </div>
      </div>
    </AdminSection>

    <AdminSection :title="t('admin.radio.cache.title')" :description="t('admin.radio.cache.description')" icon="lucide:database">
      <template #actions>
        <UiButton variant="secondary" @click="wipeCache">Clear All Cache</UiButton>
      </template>

      <div class="mb-4 flex flex-wrap items-center gap-3">
        <UiSelect v-model="filterType" :options="filterTypeOptions" size="sm" class="w-44" aria-label="Filter by slot type" @update:model-value="applyFilter" />
        <UiSelect v-if="availableVoices.length > 1" v-model="filterVoice" :options="filterVoiceOptions" size="sm" class="w-48" aria-label="Filter by voice" @update:model-value="applyFilter" />
        <UiSelect v-model="sortOption" :options="sortOptionList" size="sm" class="w-56" aria-label="Sort cached phrases" @update:model-value="applyFilter" />
        <label class="flex cursor-pointer items-center gap-2 rounded-lg border border-flixer-border bg-flixer-surface px-3 py-1.5 text-sm text-flixer-text">
          <input v-model="reusedOnly" type="checkbox" class="accent-flixer-primary" @change="applyFilter" />
          <span>Reused only (2x+)</span>
        </label>
        <input v-model="search" type="search" placeholder="Search phrase text..." class="min-w-[200px] flex-1 rounded-lg border border-flixer-border bg-flixer-surface px-3 py-1.5 text-sm text-flixer-text" @keyup.enter="applyFilter" />
      </div>

      <div class="divide-y divide-flixer-border/40 rounded-xl border border-flixer-border/70 bg-flixer-background/40">
        <div v-for="phrase in phrases" :key="phrase.id" class="flex items-center justify-between gap-4 px-4 py-3 text-sm">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="rounded bg-flixer-surface px-2 py-0.5 text-xs font-medium text-flixer-muted">{{ phrase.phraseType }}</span>
              <span class="rounded bg-flixer-primary/15 px-2 py-0.5 text-xs font-medium text-flixer-primary">
                {{ phrase.useCount }}x used ({{ Math.max(0, phrase.useCount - 1) }}x reused)
              </span>
              <span class="text-xs text-flixer-muted">
                {{ (phrase.durationMs / 1000).toFixed(1) }}s · {{ phrase.characterCount }} chars
                <template v-if="phrase.useCount > 1"> · {{ (phrase.characterCount * (phrase.useCount - 1)).toLocaleString() }} saved</template>
                · {{ phrase.voiceId }}
              </span>
            </div>
            <p class="mt-1 truncate text-flixer-text">{{ phrase.text }}</p>
          </div>
          <div class="flex items-center gap-2">
            <UiButton variant="secondary" @click="previewPhrase(phrase.id)">Play</UiButton>
            <UiButton variant="secondary" @click="removePhrase(phrase.id)">Delete</UiButton>
          </div>
        </div>
        <div v-if="!phrases.length && !loading" class="px-4 py-6 text-center text-sm text-flixer-muted">
          No cached phrases yet.
        </div>
      </div>

        <div v-if="total > pageSize" class="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-flixer-muted">
        <span>Showing {{ (page - 1) * pageSize + 1 }}–{{ Math.min(page * pageSize, total) }} of {{ total }} phrases</span>
        <div class="flex items-center gap-2">
          <UiButton variant="secondary" :disabled="loading || page <= 1" @click="goToPage(page - 1)">Previous</UiButton>
          <span class="px-2 text-xs font-medium text-flixer-text">Page {{ page }} of {{ totalPages }}</span>
          <UiButton variant="secondary" :disabled="loading || page >= totalPages" @click="goToPage(page + 1)">Next</UiButton>
        </div>
      </div>
    </AdminSection>

    <AdminSection :title="t('admin.radio.advancedCache.title')" :description="t('admin.radio.advancedCache.description')" icon="lucide:settings-2">
      <template #actions>
        <UiButton variant="secondary" @click="advancedOpen = !advancedOpen">
          {{ advancedOpen ? 'Hide Advanced' : 'Show Advanced' }}
        </UiButton>
      </template>

      <div
        class="grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out motion-reduce:transition-none"
        :class="advancedOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none -mt-4'"
        :aria-hidden="!advancedOpen"
      >
        <div class="overflow-hidden">
          <div class="space-y-4">
            <div class="divide-y divide-flixer-border/40 rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4">
              <div class="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p class="font-medium text-flixer-text">Current Cache Disk Usage</p>
                  <p class="text-xs text-flixer-muted">{{ status?.cacheStats.totalPhrases ?? 0 }} cached speech files on disk</p>
                </div>
                <span class="rounded-lg bg-flixer-surface px-3 py-1 text-sm font-semibold tabular-nums text-flixer-text">
                  {{ formatDiskBytes(status?.cacheStats.totalSizeBytes) }}
                </span>
              </div>
              <AdminToggle
                v-model="autoPruneEnabled"
                :disabled="loading || savingPolicy"
                label="Automatic Cache Cleanup"
                description="Automatically delete expired or oldest phrases when new speech clips are synthesized."
              />
            </div>

            <div class="grid gap-4 sm:grid-cols-2">
              <div class="space-y-1.5 text-sm">
                <span class="font-medium text-flixer-text">Max Cache Size (0 = unlimited)</span>
                <UiInputSelect
                  v-model="maxCacheValue"
                  v-model:select-value="maxCacheUnit"
                  type="number"
                  :min="0"
                  :step="1"
                  :options="cacheUnitOptions"
                  aria-label="Max Cache Size"
                  select-aria-label="Cache size unit"
                  :disabled="loading || savingPolicy"
                />
              </div>

              <label class="space-y-1.5 text-sm">
                <span class="font-medium text-flixer-text">Auto-Delete Unused After (days, 0 = never)</span>
                <input
                  v-model.number="autoDeleteDays"
                  type="number"
                  min="0"
                  max="3650"
                  class="h-11 w-full rounded-lg border border-flixer-border bg-flixer-background px-3 text-sm text-flixer-text"
                  :disabled="loading || savingPolicy"
                />
              </label>
            </div>

            <div class="flex flex-wrap justify-end gap-2 pt-1">
              <UiButton variant="secondary" :disabled="loading || pruning" @click="pruneNow">
                {{ pruning ? 'Pruning...' : 'Prune Now' }}
              </UiButton>
              <UiButton variant="primary" :disabled="loading || savingPolicy" @click="saveCachePolicy">
                {{ savingPolicy ? 'Saving...' : 'Save Cache Settings' }}
              </UiButton>
            </div>
          </div>
        </div>
      </div>
    </AdminSection>
  </div>
</template>
