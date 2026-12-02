<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { Input } from '@ui-sdk/vue/input'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getItemTheme, listDownloadedThemes, listSettings, syncThemes, updateSetting, type DownloadedThemeItem, type DownloadedThemesResponse } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'
import { formatBytes } from './dashboard/dashboardFormat'
import StatusPill from './StatusPill.vue'

const { t } = useI18n()
const enabled = ref(false)
const syncing = ref(false)
const loading = ref(true)
const directoryLoading = ref(true)
const directoryError = ref('')
const directory = ref<DownloadedThemesResponse | null>(null)
const search = ref('')
const page = ref(1)
const pageSize = 20

const playingId = ref<string | null>(null)
const loadingPreviewId = ref<string | null>(null)
let activeAudio: HTMLAudioElement | null = null
let activeObjectUrl: string | null = null

const items = computed<DownloadedThemeItem[]>(() => directory.value?.items ?? [])
const filteredItems = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return items.value
  return items.value.filter(
    (item) =>
      item.title.toLowerCase().includes(q)
      || item.path.toLowerCase().includes(q)
      || item.tmdbId.includes(q),
  )
})
const totalPages = computed(() => Math.max(1, Math.ceil(filteredItems.value.length / pageSize)))
const paginatedItems = computed(() => {
  const start = (page.value - 1) * pageSize
  return filteredItems.value.slice(start, start + pageSize)
})
const range = computed(() => {
  if (!filteredItems.value.length) return { from: 0, to: 0 }
  const from = (page.value - 1) * pageSize + 1
  return { from, to: Math.min(filteredItems.value.length, from + pageSize - 1) }
})

watch(search, () => {
  page.value = 1
})

watch(totalPages, (pages) => {
  if (page.value > pages) page.value = pages
})

function stopPreview() {
  if (activeAudio) {
    activeAudio.pause()
    activeAudio.src = ''
    activeAudio = null
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl)
    activeObjectUrl = null
  }
  playingId.value = null
}

async function togglePreview(item: DownloadedThemeItem) {
  if (playingId.value === item.mediaId) {
    stopPreview()
    return
  }
  stopPreview()
  loadingPreviewId.value = item.mediaId
  try {
    const [err, blob] = await catchError(getItemTheme(item.mediaId))
    if (err || !blob) {
      notify.error(describeRequestError(err, t('admin.themes.previewError')))
      return
    }
    const url = URL.createObjectURL(blob)
    activeObjectUrl = url
    const audio = new Audio(url)
    activeAudio = audio
    playingId.value = item.mediaId
    audio.addEventListener('ended', stopPreview)
    audio.addEventListener('error', stopPreview)
    await audio.play()
  } finally {
    loadingPreviewId.value = null
  }
}

async function loadDirectory() {
  directoryLoading.value = true
  directoryError.value = ''
  const [err, result] = await catchError(listDownloadedThemes())
  if (err) {
    directoryError.value = describeRequestError(err, t('admin.themes.directoryError'))
  } else {
    directory.value = result
  }
  directoryLoading.value = false
}

onMounted(async () => {
  try {
    const [error, settings] = await catchError(listSettings())
    if (error) {
      notify.error(describeRequestError(error, t('admin.themes.loadError')))
    } else {
      enabled.value = settings.find((entry) => entry.key === 'themes_enabled')?.value === true
    }
  } finally {
    loading.value = false
  }
  await loadDirectory()
})

onBeforeUnmount(stopPreview)

async function setEnabled(value: boolean) {
  const previous = enabled.value
  enabled.value = value
  const [error] = await catchError(updateSetting('themes_enabled', value))
  if (error) {
    enabled.value = previous
    notify.error(describeRequestError(error, t('admin.themes.saveError')))
  }
}

async function downloadExisting() {
  syncing.value = true
  try {
    const [error, result] = await catchError(syncThemes())
    if (error) {
      notify.error(describeRequestError(error, t('admin.themes.syncError')))
    } else {
      notify.success(t('admin.themes.queued', { queued: result.queued, eligible: result.eligible }))
    }
  } finally {
    syncing.value = false
  }
}

function formatDate(iso: string): string {
  const parsed = Date.parse(iso)
  return Number.isNaN(parsed) ? '—' : new Date(parsed).toLocaleDateString()
}
</script>

<template>
  <div class="space-y-4">
    <AdminSection :title="t('admin.themes.title')" :description="t('admin.themes.description')" icon="lucide:music">
      <template #actions>
        <StatusPill :tone="enabled ? 'good' : 'neutral'">
          {{ enabled ? t('admin.themes.activeBadge') : t('admin.themes.disabledBadge') }}
        </StatusPill>
        <UiButton type="button" variant="primary" size="xs" :disabled="!enabled || loading || syncing" @click="downloadExisting">
          {{ syncing ? t('admin.themes.syncing') : t('admin.themes.sync') }}
        </UiButton>
      </template>

      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
        <AdminToggle
          :model-value="enabled"
          :label="t('admin.themes.enabled')"
          :description="t('admin.themes.toggleHint')"
          @update:model-value="setEnabled"
        />
        <p v-if="!enabled" class="mt-2 text-xs text-amber-200/90">{{ t('admin.themes.enableFirst') }}</p>
      </div>

      <div class="mt-3 grid gap-3 sm:grid-cols-3">
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5 text-xs leading-5 text-flixer-muted">
          <div class="mb-1 flex items-center gap-1.5 font-semibold text-flixer-text">
            <Icon icon="lucide:sparkles" class="size-3.5 text-flixer-accent" />
            <span>ThemerrDB</span>
          </div>
          {{ t('admin.themes.attribution') }}
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5 text-xs leading-5 text-flixer-muted">
          <div class="mb-1 flex items-center gap-1.5 font-semibold text-flixer-text">
            <Icon icon="lucide:download" class="size-3.5 text-flixer-accent" />
            <span>yt-dlp</span>
          </div>
          {{ t('admin.themes.downloadInfo') }}
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5 text-xs leading-5 text-flixer-muted">
          <div class="mb-1 flex items-center gap-1.5 font-semibold text-flixer-text">
            <Icon icon="lucide:hard-drive" class="size-3.5 text-flixer-accent" />
            <span>Storage</span>
          </div>
          {{ t('admin.themes.storageInfo') }}
        </div>
      </div>
    </AdminSection>

    <AdminSection :title="t('admin.themes.directoryTitle')" :description="t('admin.themes.directoryDescription')" icon="lucide:list-music">
      <template #actions>
        <UiButton type="button" variant="secondary" size="xs" :disabled="directoryLoading" @click="loadDirectory">
          <Icon icon="lucide:refresh-cw" class="size-3.5" :class="directoryLoading ? 'animate-spin' : ''" />
          {{ t('admin.themes.refreshDirectory') }}
        </UiButton>
      </template>

      <div class="mb-4 grid gap-3 sm:grid-cols-3">
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.themes.downloadedMetric') }}</p>
          <p class="mt-1 font-mono text-lg font-semibold text-flixer-text">{{ items.length }}</p>
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.themes.eligibleMetric') }}</p>
          <p class="mt-1 font-mono text-lg font-semibold text-flixer-text">{{ directory?.totalEligible ?? 0 }}</p>
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.themes.sizeMetric') }}</p>
          <p class="mt-1 font-mono text-lg font-semibold text-flixer-text">{{ formatBytes(directory?.totalBytes ?? 0) }}</p>
        </div>
      </div>

      <p v-if="directoryError" role="alert" class="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ directoryError }}</p>

      <template v-if="items.length">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Input
            v-model="search"
            type="search"
            class="h-9 w-full max-w-xs rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-xs text-flixer-text placeholder:text-flixer-muted/70 outline-none transition focus:border-flixer-accent/60"
            :placeholder="t('admin.themes.searchPlaceholder')"
            :aria-label="t('admin.themes.searchPlaceholder')"
          />
          <p class="text-xs text-flixer-muted">{{ t('admin.themes.showing', { from: range.from, to: range.to, total: filteredItems.length }) }}</p>
        </div>

        <div v-if="paginatedItems.length" class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
          <table class="w-full min-w-[42rem] border-collapse text-left text-xs">
            <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
              <tr>
                <th class="px-4 py-2.5 font-semibold">Title</th>
                <th class="px-3 py-2.5 font-semibold">Location</th>
                <th class="px-3 py-2.5 font-semibold">Path</th>
                <th class="px-3 py-2.5 font-semibold">Size</th>
                <th class="px-3 py-2.5 font-semibold">Updated</th>
                <th class="px-4 py-2.5 text-right font-semibold">Audio</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-flixer-border/40">
              <tr v-for="item in paginatedItems" :key="item.mediaId" class="transition hover:bg-white/[0.02]">
                <td class="px-4 py-2.5">
                  <p class="font-semibold text-flixer-text">{{ item.title }}</p>
                  <p class="text-[11px] text-flixer-muted">{{ item.type === 'series' ? 'Series' : 'Movie' }}<span v-if="item.year"> · {{ item.year }}</span></p>
                </td>
                <td class="px-3 py-2.5">
                  <StatusPill :tone="item.location === 'alongside' ? 'accent' : 'neutral'">
                    {{ item.location === 'alongside' ? t('admin.themes.locationAlongside') : t('admin.themes.locationCache') }}
                  </StatusPill>
                </td>
                <td class="max-w-xs truncate px-3 py-2.5 font-mono text-[11px] text-flixer-muted" :title="item.path">{{ item.path }}</td>
                <td class="px-3 py-2.5 font-mono text-flixer-text">{{ formatBytes(item.sizeBytes) }}</td>
                <td class="px-3 py-2.5 text-flixer-muted">{{ formatDate(item.updatedAt) }}</td>
                <td class="px-4 py-2.5 text-right">
                  <UiButton
                    v-if="enabled"
                    type="button"
                    variant="secondary"
                    size="xs"
                    :disabled="loadingPreviewId === item.mediaId"
                    @click="togglePreview(item)"
                  >
                    <Icon :icon="playingId === item.mediaId ? 'lucide:square' : 'lucide:play'" class="size-3" />
                    {{ playingId === item.mediaId ? t('admin.themes.stopPreview') : t('admin.themes.playPreview') }}
                  </UiButton>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('admin.themes.noMatches') }}</p>

        <div v-if="totalPages > 1" class="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-flixer-muted">
          <span>{{ t('admin.themes.pageOf', { page, pages: totalPages }) }}</span>
          <div class="flex items-center gap-2">
            <UiButton type="button" variant="secondary" size="xs" :disabled="page <= 1" @click="page -= 1">{{ t('admin.themes.previousPage') }}</UiButton>
            <UiButton type="button" variant="secondary" size="xs" :disabled="page >= totalPages" @click="page += 1">{{ t('admin.themes.nextPage') }}</UiButton>
          </div>
        </div>
      </template>
      <p v-else-if="!directoryLoading && !directoryError" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('admin.themes.emptyDirectory') }}</p>
    </AdminSection>
  </div>
</template>
