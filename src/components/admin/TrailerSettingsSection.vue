<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { Input } from '@ui-sdk/vue/input'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { listCachedTrailers, listSettings, removeItemTrailerCache, updateSetting, type CachedTrailerItem, type CachedTrailersResponse } from '../../api'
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
const loading = ref(true)
const saving = ref(false)
const directoryLoading = ref(true)
const directoryError = ref('')
const directory = ref<CachedTrailersResponse | null>(null)
const removingId = ref<string | null>(null)
const search = ref('')
const page = ref(1)
const pageSize = 20

const items = computed<CachedTrailerItem[]>(() => directory.value?.items ?? [])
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

async function loadDirectory() {
  directoryLoading.value = true
  directoryError.value = ''
  const [err, result] = await catchError(listCachedTrailers())
  if (err) {
    directoryError.value = describeRequestError(err, t('admin.trailers.directoryError'))
  } else {
    directory.value = result
  }
  directoryLoading.value = false
}

onMounted(async () => {
  const [error, settings] = await catchError(listSettings())
  if (error) notify.error(describeRequestError(error, t('admin.trailers.loadError')))
  else enabled.value = settings.find((entry) => entry.key === 'trailers_cache_enabled')?.value === true
  loading.value = false
  await loadDirectory()
})

async function setEnabled(value: boolean) {
  saving.value = true
  const [error] = await catchError(updateSetting('trailers_cache_enabled', value))
  if (error) notify.error(describeRequestError(error, t('admin.trailers.saveError')))
  else enabled.value = value
  saving.value = false
}

async function removeCached(item: CachedTrailerItem) {
  removingId.value = item.mediaId
  try {
    const [err] = await catchError(removeItemTrailerCache(item.mediaId))
    if (err) {
      notify.error(describeRequestError(err, t('admin.trailers.removeError')))
      return
    }
    notify.success(t('admin.trailers.removed', { title: item.title }))
    await loadDirectory()
  } finally {
    removingId.value = null
  }
}

function formatDate(iso: string): string {
  const parsed = Date.parse(iso)
  return Number.isNaN(parsed) ? '—' : new Date(parsed).toLocaleDateString()
}
</script>

<template>
  <div class="space-y-4">
    <AdminSection :title="t('admin.trailers.title')" :description="t('admin.trailers.description')" icon="lucide:film">
      <template #actions>
        <StatusPill :tone="enabled ? 'good' : 'neutral'">
          {{ enabled ? t('admin.trailers.activeBadge') : t('admin.trailers.disabledBadge') }}
        </StatusPill>
      </template>

      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
        <AdminToggle
          :model-value="enabled"
          :disabled="loading || saving"
          :label="t('admin.trailers.cache')"
          :description="t('admin.trailers.cacheDescription')"
          @update:model-value="setEnabled"
        />
      </div>

      <div class="mt-3 flex items-start gap-2.5 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5 text-xs leading-5 text-flixer-muted">
        <Icon icon="lucide:hard-drive" class="mt-0.5 size-4 shrink-0 text-flixer-accent" />
        <p>{{ t('admin.trailers.storage') }}</p>
      </div>
    </AdminSection>

    <AdminSection :title="t('admin.trailers.directoryTitle')" :description="t('admin.trailers.directoryDescription')" icon="lucide:clapperboard">
      <template #actions>
        <UiButton type="button" variant="secondary" size="xs" :disabled="directoryLoading" @click="loadDirectory">
          <Icon icon="lucide:refresh-cw" class="size-3.5" :class="directoryLoading ? 'animate-spin' : ''" />
          {{ t('admin.trailers.refreshDirectory') }}
        </UiButton>
      </template>

      <div class="mb-4 grid gap-3 sm:grid-cols-2">
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.trailers.countMetric') }}</p>
          <p class="mt-1 font-mono text-lg font-semibold text-flixer-text">{{ items.length }}</p>
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.trailers.sizeMetric') }}</p>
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
            :placeholder="t('admin.trailers.searchPlaceholder')"
            :aria-label="t('admin.trailers.searchPlaceholder')"
          />
          <p class="text-xs text-flixer-muted">{{ t('admin.trailers.showing', { from: range.from, to: range.to, total: filteredItems.length }) }}</p>
        </div>

        <div v-if="paginatedItems.length" class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
          <table class="w-full min-w-[40rem] border-collapse text-left text-xs">
            <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
              <tr>
                <th class="px-4 py-2.5 font-semibold">Title</th>
                <th class="px-3 py-2.5 font-semibold">File</th>
                <th class="px-3 py-2.5 font-semibold">Size</th>
                <th class="px-3 py-2.5 font-semibold">Cached</th>
                <th class="px-4 py-2.5 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-flixer-border/40">
              <tr v-for="item in paginatedItems" :key="item.mediaId" class="transition hover:bg-white/[0.02]">
                <td class="px-4 py-2.5">
                  <p class="font-semibold text-flixer-text">{{ item.title }}</p>
                  <p class="text-[11px] text-flixer-muted">{{ item.type === 'series' ? 'Series' : 'Movie' }}<span v-if="item.year"> · {{ item.year }}</span></p>
                </td>
                <td class="max-w-xs truncate px-3 py-2.5 font-mono text-[11px] text-flixer-muted" :title="item.path">{{ item.path }}</td>
                <td class="px-3 py-2.5 font-mono text-flixer-text">{{ formatBytes(item.sizeBytes) }}</td>
                <td class="px-3 py-2.5 text-flixer-muted">{{ formatDate(item.updatedAt) }}</td>
                <td class="px-4 py-2.5 text-right">
                  <UiButton
                    type="button"
                    variant="secondary"
                    size="xs"
                    :disabled="removingId === item.mediaId"
                    @click="removeCached(item)"
                  >
                    {{ removingId === item.mediaId ? t('admin.trailers.removing') : t('admin.trailers.remove') }}
                  </UiButton>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('admin.trailers.noMatches') }}</p>

        <div v-if="totalPages > 1" class="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-flixer-muted">
          <span>{{ t('admin.trailers.pageOf', { page, pages: totalPages }) }}</span>
          <div class="flex items-center gap-2">
            <UiButton type="button" variant="secondary" size="xs" :disabled="page <= 1" @click="page -= 1">{{ t('admin.trailers.previousPage') }}</UiButton>
            <UiButton type="button" variant="secondary" size="xs" :disabled="page >= totalPages" @click="page += 1">{{ t('admin.trailers.nextPage') }}</UiButton>
          </div>
        </div>
      </template>
      <p v-else-if="!directoryLoading && !directoryError" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('admin.trailers.emptyDirectory') }}</p>
    </AdminSection>
  </div>
</template>
