<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Input } from '@ui-sdk/vue/input'
import { Textarea } from '@ui-sdk/vue/textarea'
import UiButton from '../ui/UiButton.vue'
import UiFileTrigger from '../ui/UiFileTrigger.vue'
import UiSelect from '../ui/UiSelect.vue'
import { ModalClosedError, ModalContent, ModalDescription, ModalRoot, ModalTitle, openModal, useModalContext } from '@kolirt/vue-modal'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { addMediaItemImage, applyMediaItemFlixerDb, getMediaItem, getMediaMatchConflicts, listMediaItems, listMediaLibraries, lookupMediaItemFlixerDb, MEDIA_IMAGE_TYPES, refreshMediaItem, removeMediaItemImage, scanLibraryFolders, updateMediaItem, type AdminMediaItemSummary, type FlixerDbPreview, type MediaImageType, type MediaItemChanges, type MediaItemDetail, type MediaMatchConflict } from '../../api'
import { getCloudStatus, type CloudEntitlementStatus } from '../../api/cloud'
import { confirmAction } from '../../composables/confirm'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import AuthImage from '../ui/AuthImage.vue'
import StatusPill from './StatusPill.vue'
import SubtitlePanel from './SubtitlePanel.vue'
import MediaFolderPicker, { type PickedFolder } from './MediaFolderPicker.vue'

const props = defineProps<{ itemId: string }>()

defineOptions({ modalGroup: 'default' })

const { close, confirm } = useModalContext<boolean | 'chapters'>()
const { t } = useI18n()

const ACCEPTED_IMAGES = 'image/png,image/jpeg,image/webp,image/gif'
const MAX_IMAGE_BYTES = 15 * 1024 * 1024
const COMMON_PROVIDER_IDS = ['flixer', 'tmdb', 'tvdb', 'imdb', 'omdb', 'anilist', 'anidb', 'mal', 'musicbrainz', 'discogs', 'audiodb']

const item = ref<MediaItemDetail | null>(null)
const loadError = ref('')
const saveError = ref('')
const imageError = ref('')
const matchError = ref('')
const matchConflicts = ref<MediaMatchConflict[]>([])
const saving = ref(false)
const imageBusy = ref(false)
const recoveryBusy = ref(false)
type ModalTab = 'details' | 'episodes' | 'review' | 'ids' | 'images' | 'subtitles' | 'flixerdb' | 'source'
const activeTab = ref<ModalTab>('details')

const cloudStatus = ref<CloudEntitlementStatus | null>(null)
const isCloudConnected = computed(() => Boolean(cloudStatus.value?.connected && !cloudStatus.value?.stale))
const flixerDbId = ref('')
const flixerDbTitle = ref('')
const flixerDbYear = ref<number | null>(null)
const flixerDbPreview = ref<FlixerDbPreview | null>(null)
const flixerDbLoading = ref(false)
const flixerDbApplying = ref(false)
const flixerDbError = ref('')
const flixerDbApplyMetadata = ref(true)
const flixerDbApplyIds = ref(true)
const flixerDbApplyImages = ref(true)
const flixerDbApplyLyrics = ref(true)

const changed = ref(false)
const reviewChildren = ref<AdminMediaItemSummary[]>([])
const reviewSeasonIds = ref<Set<string>>(new Set())
const childSeasons = ref<AdminMediaItemSummary[]>([])
const childEpisodes = ref<AdminMediaItemSummary[]>([])
const activeSeasonId = ref<string>('')
const loadingChildren = ref(false)
const navStack = ref<string[]>([])
const showAllProviders = ref(false)
const newImageType = ref<MediaImageType>('poster')
const imageTargetId = ref('')
const imageTargetCache = ref<Record<string, MediaItemDetail>>({})
const loadingImageTarget = ref(false)

const title = ref('')
const sortTitle = ref('')
const year = ref<number | null>(null)
const seasonNumber = ref<number | null>(null)
const episodeNumber = ref<number | null>(null)
const episodeEndNumber = ref<number | null>(null)
const episodeOrder = ref<'aired' | 'dvd' | 'absolute'>('aired')
const overview = ref('')
const providerIds = ref<Record<string, string>>({})
const newProviderName = ref('')

const inputClass = 'rounded border border-flixer-border bg-flixer-background px-3 py-1.5 text-sm text-flixer-text'
const hasSubtitles = computed(() => ['movie', 'episode', 'video'].includes(item.value?.type ?? ''))
const hasChapterEditor = computed(() => ['movie', 'episode', 'video'].includes(item.value?.type ?? ''))

const hasEpisodeNumbers = computed(() => item.value?.type === 'episode' || item.value?.type === 'track')
const hasSeasonNumber = computed(() => item.value?.type === 'season' || item.value?.type === 'episode')
const canSave = computed(() => title.value.trim().length > 0 && !saving.value)
const activeImageItem = computed(() => {
  if (imageTargetId.value && imageTargetId.value !== item.value?.id) {
    return imageTargetCache.value[imageTargetId.value] ?? null
  }
  return item.value
})
const images = computed(() => activeImageItem.value?.images ?? [])
const providerFields = computed(() => {
  const all = [...new Set([...COMMON_PROVIDER_IDS, ...Object.keys(providerIds.value)])]
  if (showAllProviders.value) return all
  const relevant = item.value
    ? ['artist', 'album', 'track'].includes(item.value.type)
      ? ['flixer', 'musicbrainz', 'audiodb', 'discogs']
      : ['flixer', 'tmdb', 'tvdb', 'imdb', 'omdb', 'anilist', 'anidb', 'mal']
    : COMMON_PROVIDER_IDS
  return all.filter((p) => relevant.includes(p) || Boolean(providerIds.value[p]?.trim()))
})
const hasChildrenTab = computed(() => ['series', 'season', 'album'].includes(item.value?.type ?? ''))
const modalTabs = computed(() => {
  const tabs: Array<{ id: ModalTab; label: string; badge?: number }> = [
    { id: 'details', label: 'Details' },
  ]
  if (hasChildrenTab.value) {
    const label = item.value?.type === 'album' ? 'Tracks' : item.value?.type === 'season' ? 'Episodes' : 'Seasons & Episodes'
    tabs.push({ id: 'episodes', label, badge: item.value?.childCount || undefined })
  }
  if (reviewChildren.value.length > 0) {
    tabs.push({ id: 'review', label: 'Review Queue', badge: reviewChildren.value.length })
  }
  tabs.push({ id: 'ids', label: t('admin.media.providerIds') })
  tabs.push({ id: 'images', label: t('admin.media.images'), badge: item.value?.images.length || undefined })
  if (hasSubtitles.value) {
    tabs.push({ id: 'subtitles', label: 'Subtitles' })
  }
  if (isCloudConnected.value) {
    tabs.push({ id: 'flixerdb', label: 'FlixerDB' })
  }
  tabs.push({ id: 'source', label: 'Source & Tools' })
  return tabs
})
const hasUnsavedFormChanges = computed(() => {
  if (!item.value) return false
  const current = item.value
  const previousOverview = typeof current.metadata.overview === 'string' ? current.metadata.overview : ''
  return title.value.trim() !== current.title ||
    (sortTitle.value.trim() || null) !== current.sortTitle ||
    numberOrNull(year.value) !== current.year ||
    numberOrNull(seasonNumber.value) !== current.seasonNumber ||
    numberOrNull(episodeNumber.value) !== current.episodeNumber ||
    numberOrNull(episodeEndNumber.value) !== current.episodeEndNumber ||
    (current.type === 'series' && episodeOrder.value !== (current.metadata.episodeOrder === 'dvd' || current.metadata.episodeOrder === 'absolute' ? current.metadata.episodeOrder : 'aired')) ||
    overview.value !== previousOverview ||
    providerFields.value.some((provider) => (providerIds.value[provider]?.trim() ?? '') !== (current.providerIds[provider] ?? ''))
})

// A cleared number box is v-model.number's empty string; treat it as "no value".
function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function applyDetail(detail: MediaItemDetail) {
  item.value = detail
  imageTargetId.value = detail.id
  imageTargetCache.value = {}
  title.value = detail.title
  sortTitle.value = detail.sortTitle ?? ''
  year.value = detail.year
  seasonNumber.value = detail.seasonNumber
  episodeNumber.value = detail.episodeNumber
  episodeEndNumber.value = detail.episodeEndNumber
  episodeOrder.value = detail.metadata.episodeOrder === 'dvd' || detail.metadata.episodeOrder === 'absolute' ? detail.metadata.episodeOrder : 'aired'
  overview.value = typeof detail.metadata.overview === 'string' ? detail.metadata.overview : ''
  providerIds.value = { ...detail.providerIds }
}

function addProviderField() {
  const provider = newProviderName.value.trim().toLowerCase()
  if (!/^[a-z][a-z0-9_-]{0,31}$/.test(provider)) {
    saveError.value = t('admin.media.providerIdInvalid')
    return
  }
  providerIds.value = { ...providerIds.value, [provider]: providerIds.value[provider] ?? '' }
  newProviderName.value = ''
  saveError.value = ''
}

async function loadChildrenTab(detail: MediaItemDetail) {
  childSeasons.value = []
  childEpisodes.value = []
  activeSeasonId.value = ''
  if (!['series', 'season', 'album'].includes(detail.type)) return
  loadingChildren.value = true
  try {
    const [err, page] = await catchError(listMediaItems({ parentId: detail.id, size: 200 }))
    if (err || !page) return
    if (detail.type === 'series') {
      const seasons = page.items.filter((c) => c.type === 'season').sort((a, b) => (a.seasonNumber ?? 0) - (b.seasonNumber ?? 0))
      const directEps = page.items.filter((c) => c.type === 'episode').sort((a, b) => (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0))
      childSeasons.value = seasons
      if (seasons.length > 0) {
        await selectSeason(seasons[0].id)
      } else {
        childEpisodes.value = directEps
      }
    } else {
      childEpisodes.value = [...page.items].sort(
        (a, b) => (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0) || a.title.localeCompare(b.title)
      )
    }
  } finally {
    loadingChildren.value = false
  }
}

async function selectSeason(seasonId: string) {
  activeSeasonId.value = seasonId
  loadingChildren.value = true
  try {
    const [err, page] = await catchError(listMediaItems({ parentId: seasonId, size: 200 }))
    if (!err && page) {
      childEpisodes.value = [...page.items].sort(
        (a, b) => (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0) || a.title.localeCompare(b.title)
      )
    }
  } finally {
    loadingChildren.value = false
  }
}

function itemNeedsReview(entry: { matchConfidence?: string | null }) {
  return ['low', 'unidentified', 'unknown'].includes(entry.matchConfidence ?? 'unknown')
}

async function loadReviewChildren(detail: MediaItemDetail) {
  reviewChildren.value = []
  reviewSeasonIds.value = new Set()
  if (!['series', 'season', 'album'].includes(detail.type)) return
  const [err, page] = await catchError(listMediaItems({ parentId: detail.id, review: true, size: 200 }))
  if (err || !page) return
  const itemsToReview: AdminMediaItemSummary[] = []
  const flaggedSeasons = new Set<string>()
  for (const child of page.items) {
    if (child.type === 'season') {
      if (itemNeedsReview(child)) {
        itemsToReview.push(child)
        flaggedSeasons.add(child.id)
      }
    } else if (itemNeedsReview(child)) {
      itemsToReview.push(child)
    }
  }
  const seasons = page.items.filter((c) => c.type === 'season')
  if (seasons.length > 0) {
    const seasonPages = await Promise.all(
      seasons.map(async (s) => ({
        seasonId: s.id,
        res: await catchError(listMediaItems({ parentId: s.id, review: true, size: 200 })),
      }))
    )
    for (const { seasonId, res: [sErr, sPage] } of seasonPages) {
      if (!sErr && sPage) {
        const eps = sPage.items.filter((ep) => itemNeedsReview(ep))
        if (eps.length > 0) {
          flaggedSeasons.add(seasonId)
          itemsToReview.push(...eps)
        }
      }
    }
  }
  reviewSeasonIds.value = flaggedSeasons
  reviewChildren.value = itemsToReview
}

async function openChildItem(childId: string) {
  if (item.value) {
    navStack.value = [...navStack.value, item.value.id]
  }
  activeTab.value = 'details'
  await load(childId)
}

async function goBackParent() {
  const prev = navStack.value[navStack.value.length - 1]
  if (!prev) return
  navStack.value = navStack.value.slice(0, -1)
  activeTab.value = 'details'
  await load(prev)
}

async function load(targetId = props.itemId) {
  loadError.value = ''
  matchError.value = ''
  matchConflicts.value = []
  flixerDbPreview.value = null
  flixerDbError.value = ''
  void catchError(getCloudStatus()).then(([err, status]) => {
    if (!err && status) cloudStatus.value = status
  })
  const [error, result] = await catchError(getMediaItem(targetId))
  if (error) {
    loadError.value = describeRequestError(error, t('admin.media.detailError'))
  } else {
    applyDetail(result)
    flixerDbId.value = result.providerIds?.flixer || result.providerIds?.flixerdb || ''
    flixerDbTitle.value = result.title
    flixerDbYear.value = result.year ?? null
    void loadReviewChildren(result)
    void loadChildrenTab(result)
    if (result.type === 'movie' || result.type === 'series') {
      const [conflictError, conflicts] = await catchError(getMediaMatchConflicts(targetId))
      if (conflictError) matchError.value = describeRequestError(conflictError, t('admin.media.matchConflictError'))
      else matchConflicts.value = conflicts
    }
  }
}

async function recoverSources() {
  const current = item.value
  if (!current || recoveryBusy.value) return
  recoveryBusy.value = true
  try {
    const [libraryError, libraries] = await catchError(listMediaLibraries())
    if (libraryError) {
      notify.error(describeRequestError(libraryError, t('admin.media.recoverError')))
      return
    }
    const library = libraries.find((entry) => entry.id === current.libraryId)
    if (!library) {
      notify.error(t('admin.media.recoverLibraryMissing'))
      return
    }
    const [pickerError, folders] = await catchError(openModal<PickedFolder[]>(MediaFolderPicker, { props: { library } }))
    if (pickerError) {
      if (!(pickerError instanceof ModalClosedError)) notify.error(describeRequestError(pickerError, t('admin.media.recoverError')))
      return
    }
    if (!folders.length) return
    const [scanError, result] = await catchError(scanLibraryFolders(library.id, folders.map(({ rootId, path }) => ({ rootId, path }))))
    if (scanError) notify.error(describeRequestError(scanError, t('admin.media.recoverError')))
    else if (result.alreadyQueued) notify.info(t('admin.libraries.folderScanAlreadyQueued'))
    else if (result.queued) notify.success(t('admin.media.recoverQueued'))
    else notify.error(t('admin.media.recoverError'))
  } finally {
    recoveryBusy.value = false
  }
}

// Only send fields that changed so untouched ones stay owned by the indexer.
async function fetchFromFlixerDb(bySearch = false) {
  if (!item.value || flixerDbLoading.value) return
  flixerDbLoading.value = true
  flixerDbError.value = ''
  const [err, result] = await catchError(
    lookupMediaItemFlixerDb(item.value.id, {
      flixerId: bySearch ? undefined : flixerDbId.value.trim() || undefined,
      title: bySearch ? flixerDbTitle.value.trim() || item.value.title : undefined,
      year: bySearch ? flixerDbYear.value : undefined,
    }),
  )
  flixerDbLoading.value = false
  if (err || !result) {
    flixerDbError.value = describeRequestError(err, 'Could not find matching entry on FlixerDB.')
    return
  }
  flixerDbPreview.value = result
  if (result.slug || result.shortId) {
    flixerDbId.value = result.slug || result.shortId
  }
}

async function applyFromFlixerDb() {
  if (!item.value || flixerDbApplying.value) return
  flixerDbApplying.value = true
  flixerDbError.value = ''
  const [err, updated] = await catchError(
    applyMediaItemFlixerDb(item.value.id, {
      flixerId: flixerDbId.value.trim() || flixerDbPreview.value?.slug || flixerDbPreview.value?.shortId || undefined,
      applyMetadata: flixerDbApplyMetadata.value,
      applyIds: flixerDbApplyIds.value,
      applyImages: flixerDbApplyImages.value,
      applyLyrics: flixerDbApplyLyrics.value,
    }),
  )
  flixerDbApplying.value = false
  if (err || !updated) {
    flixerDbError.value = describeRequestError(err, 'Could not update item from FlixerDB.')
    return
  }
  applyDetail(updated)
  changed.value = true
  notify.success('Updated item from FlixerDB.')
}

async function save() {
  if (!item.value || !canSave.value) return
  const current = item.value
  const changes: MediaItemChanges = {}
  if (title.value.trim() !== current.title) changes.title = title.value.trim()
  if ((sortTitle.value.trim() || null) !== current.sortTitle) changes.sortTitle = sortTitle.value.trim() || null
  if (numberOrNull(year.value) !== current.year) changes.year = numberOrNull(year.value)
  if (numberOrNull(seasonNumber.value) !== current.seasonNumber) changes.seasonNumber = numberOrNull(seasonNumber.value)
  if (numberOrNull(episodeNumber.value) !== current.episodeNumber) changes.episodeNumber = numberOrNull(episodeNumber.value)
  if (numberOrNull(episodeEndNumber.value) !== current.episodeEndNumber) changes.episodeEndNumber = numberOrNull(episodeEndNumber.value)
  const previousOverview = typeof current.metadata.overview === 'string' ? current.metadata.overview : ''
  if (overview.value !== previousOverview) changes.overview = overview.value.trim() || null
  const providerChanges: NonNullable<MediaItemChanges['providerIds']> = {}
  for (const provider of providerFields.value) {
    const next = providerIds.value[provider]?.trim() ?? ''
    const previous = current.providerIds[provider] ?? ''
    if (next !== previous) providerChanges[provider] = next || null
  }
  if (Object.keys(providerChanges).length > 0) changes.providerIds = providerChanges
  const prevOrder = current.metadata.episodeOrder === 'dvd' || current.metadata.episodeOrder === 'absolute' ? current.metadata.episodeOrder : 'aired'
  if (current.type === 'series' && episodeOrder.value !== prevOrder) {
    changes.episodeOrder = episodeOrder.value
  }

  if (Object.keys(changes).length === 0) {
    confirm(changed.value)
    return
  }
  saving.value = true
  saveError.value = ''
  try {
    const [error, updated] = await catchError(updateMediaItem(current.id, changes))
    if (error) {
      saveError.value = describeRequestError(error, t('admin.media.saveError'))
    } else {
      if (updated.nfoWriteFailed) notify.error(t('admin.media.nfoWriteFailed'))
      if (changes.providerIds || changes.episodeOrder) {
        const [refreshError, refresh] = await catchError(refreshMediaItem(current.id, true))
        if (refreshError) {
          notify.error(describeRequestError(refreshError, t('admin.media.providerIdRescanError')))
        } else if (refresh.alreadyQueued) {
          notify.success(t('admin.media.rescanAlreadyQueued'))
        } else {
          notify.success(t('admin.media.providerIdsSaved'))
        }
      } else {
        notify.success(t('admin.media.saved'))
      }
      confirm(true)
    }
  } finally {
    saving.value = false
  }
}

async function selectImageTarget(targetId: string) {
  imageTargetId.value = targetId
  imageError.value = ''
  if (!item.value || targetId === item.value.id || imageTargetCache.value[targetId]) return
  loadingImageTarget.value = true
  try {
    const [err, detail] = await catchError(getMediaItem(targetId))
    if (err) {
      imageError.value = describeRequestError(err, t('admin.media.detailError'))
    } else if (detail) {
      imageTargetCache.value = { ...imageTargetCache.value, [targetId]: detail }
    }
  } finally {
    loadingImageTarget.value = false
  }
}

async function onFileChosen(files: File[]) {
  const file = files[0]
  const target = activeImageItem.value
  if (!file || !target) return
  if (!ACCEPTED_IMAGES.split(',').includes(file.type)) {
    imageError.value = t('admin.media.imageInvalidType')
    return
  }
  if (file.size > MAX_IMAGE_BYTES) {
    imageError.value = t('admin.media.imageTooLarge')
    return
  }
  imageBusy.value = true
  imageError.value = ''
  try {
    const [error, detail] = await catchError(addMediaItemImage(target.id, newImageType.value, file))
    if (error) {
      imageError.value = describeRequestError(error, t('admin.media.imageAddError'))
    } else {
      if (target.id === item.value?.id) {
        item.value = detail
      } else {
        imageTargetCache.value = { ...imageTargetCache.value, [target.id]: detail }
      }
      changed.value = true
      notify.success(t('admin.media.imageAdded'))
    }
  } finally {
    imageBusy.value = false
  }
}

async function removeImage(index: number) {
  const target = activeImageItem.value
  if (!target || !(await confirmAction(t('admin.media.confirmRemoveImage'), { danger: true }))) return
  imageBusy.value = true
  imageError.value = ''
  try {
    const [error, detail] = await catchError(removeMediaItemImage(target.id, index))
    if (error) {
      imageError.value = describeRequestError(error, t('admin.media.imageRemoveError'))
    } else {
      if (target.id === item.value?.id) {
        item.value = detail
      } else {
        imageTargetCache.value = { ...imageTargetCache.value, [target.id]: detail }
      }
      changed.value = true
      notify.success(t('admin.media.imageRemoved'))
    }
  } finally {
    imageBusy.value = false
  }
}

async function openChapters() {
  if (hasUnsavedFormChanges.value && !(await confirmAction(t('admin.media.chaptersDiscardWarning')))) return
  confirm('chapters')
}

function imageLabel(image: MediaItemDetail['images'][number]) {
  const size = image.width && image.height ? ` · ${image.width}×${image.height}` : ''
  return `${t(`admin.media.imageTypes.${image.type}`, image.type)}${size}`
}

function imagePath(image: MediaItemDetail['images'][number]): string | null {
  const path = (image as { path?: string | null }).path
  return typeof path === 'string' && path.length > 0 ? path : null
}

void load()
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-4xl flex-col rounded-xl border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header border-b border-flixer-border/70 pb-4">
        <div class="flex items-center justify-between gap-3">
          <div class="flex min-w-0 items-center gap-2.5">
            <ModalTitle class="truncate text-lg font-semibold">{{ item ? t('admin.media.editTitle', { title: item.title }) : t('admin.media.edit') }}</ModalTitle>
            <StatusPill v-if="item" tone="accent">{{ item.type }}</StatusPill>
            <StatusPill v-if="item && itemNeedsReview(item)" tone="warn">Needs review · {{ item.matchConfidence || 'unknown' }}</StatusPill>
            <button
              v-else-if="reviewChildren.length > 0"
              type="button"
              class="inline-flex shrink-0 items-center rounded px-2 py-0.5 text-[11px] font-semibold bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
              @click="activeTab = 'review'"
            >
              {{ reviewChildren.length }} to review
            </button>
            <span v-if="item?.year" class="text-xs text-flixer-muted">{{ item.year }}</span>
          </div>
          <Button v-if="navStack.length" type="button" class="h-auto shrink-0 rounded border border-flixer-border bg-transparent px-2.5 py-1 text-xs font-semibold text-flixer-text hover:bg-white/5" @click="goBackParent">
            ← Back
          </Button>
        </div>
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">{{ t('admin.media.modalDescription') }}</ModalDescription>

        <nav v-if="item" class="mt-4 flex flex-wrap gap-1.5" role="tablist">
          <button
            v-for="tab in modalTabs"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.id"
            class="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition"
            :class="activeTab === tab.id
              ? 'border-flixer-accent/60 bg-flixer-primary/20 text-flixer-text'
              : 'border-flixer-border/60 bg-flixer-background/40 text-flixer-muted hover:border-flixer-border hover:text-flixer-text'"
            @click="activeTab = tab.id"
          >
            <span>{{ tab.label }}</span>
            <span v-if="tab.badge !== undefined" class="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px]">{{ tab.badge }}</span>
          </button>
        </nav>
      </header>

      <p v-if="loadError" role="alert" class="mt-4 text-sm text-red-300">{{ loadError }}</p>

      <form v-else-if="item" id="media-item-form" class="mt-4 flex min-h-24 flex-1 flex-col gap-5 overflow-y-auto pr-1" @submit.prevent="save">
        <!-- Tab: Details -->
        <div v-show="activeTab === 'details'" class="grid gap-4">
          <section v-if="itemNeedsReview(item)" role="status" class="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
            <p class="font-semibold text-amber-200">This item needs review ({{ item.matchConfidence || 'unknown' }})</p>
            <p v-if="item.matchEvidence" class="mt-1 text-xs text-flixer-muted">{{ item.matchEvidence }}</p>
          </section>

          <section v-if="reviewChildren.length > 0" role="status" class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
            <div>
              <p class="font-semibold text-amber-200">{{ reviewChildren.length }} {{ reviewChildren.length === 1 ? 'item needs' : 'items need' }} review</p>
              <p class="mt-0.5 text-xs text-flixer-muted">Open the Review Queue tab to inspect and fix unmatched or low-confidence items.</p>
            </div>
            <Button type="button" class="h-auto shrink-0 rounded border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/30" @click="activeTab = 'review'">
              View Review Queue →
            </Button>
          </section>

          <section v-if="matchConflicts.length || matchError" role="status" class="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
            <p v-if="matchError" role="alert">{{ matchError }}</p>
            <template v-else>
              <p class="font-semibold">{{ t('admin.media.matchConflictTitle') }}</p>
              <p class="mt-1 text-flixer-muted">{{ t('admin.media.matchConflictDescription') }}</p>
              <p class="mt-2 break-all">{{ t('admin.media.matchConflictCurrent', { path: item.path }) }}</p>
              <ul class="mt-2 space-y-1">
                <li v-for="conflict in matchConflicts" :key="conflict.id" class="break-all">
                  {{ conflict.title }} — {{ conflict.path }} ({{ conflict.providers.join(', ') }})
                </li>
              </ul>
            </template>
          </section>

          <div class="grid gap-3 sm:grid-cols-2">
            <label class="flex flex-col gap-1 text-xs text-flixer-muted sm:col-span-2">
              {{ t('admin.media.fieldTitle') }}
              <Input v-model="title" type="text" maxlength="1000" required :class="inputClass" />
            </label>
            <label class="flex flex-col gap-1 text-xs text-flixer-muted">
              {{ t('admin.media.fieldSortTitle') }}
              <Input v-model="sortTitle" type="text" maxlength="1000" :class="inputClass" />
            </label>
            <label class="flex flex-col gap-1 text-xs text-flixer-muted">
              {{ t('admin.media.fieldYear') }}
              <Input :model-value="year === null ? '' : String(year)" type="number" min="0" :class="inputClass" @update:model-value="year = $event === '' ? null : Number($event)" />
            </label>
            <label v-if="hasSeasonNumber" class="flex flex-col gap-1 text-xs text-flixer-muted">
              {{ t('admin.media.fieldSeason') }}
              <Input :model-value="seasonNumber === null ? '' : String(seasonNumber)" type="number" min="0" :class="inputClass" @update:model-value="seasonNumber = $event === '' ? null : Number($event)" />
            </label>
            <template v-if="hasEpisodeNumbers">
              <label class="flex flex-col gap-1 text-xs text-flixer-muted">
                {{ t('admin.media.fieldEpisode') }}
                <Input :model-value="episodeNumber === null ? '' : String(episodeNumber)" type="number" min="0" :class="inputClass" @update:model-value="episodeNumber = $event === '' ? null : Number($event)" />
              </label>
              <label class="flex flex-col gap-1 text-xs text-flixer-muted">
                {{ t('admin.media.fieldEpisodeEnd') }}
                <Input :model-value="episodeEndNumber === null ? '' : String(episodeEndNumber)" type="number" min="0" :class="inputClass" @update:model-value="episodeEndNumber = $event === '' ? null : Number($event)" />
              </label>
            </template>
            <label v-if="item.type === 'series'" class="flex flex-col gap-1 text-xs text-flixer-muted sm:col-span-2">
              Episode Order
              <select v-model="episodeOrder" :class="inputClass">
                <option value="aired">Aired Order (Default)</option>
                <option value="dvd">DVD Order</option>
                <option value="absolute">Absolute Order</option>
              </select>
            </label>
            <label class="flex flex-col gap-1 text-xs text-flixer-muted sm:col-span-2">
              {{ t('admin.media.fieldOverview') }}
              <Textarea v-model="overview" rows="5" maxlength="20000" :class="inputClass" />
            </label>
          </div>
        </div>

        <!-- Tab: Seasons & Episodes / Tracks -->
        <section v-show="activeTab === 'episodes'" v-if="hasChildrenTab" class="space-y-4">
          <div v-if="item.type === 'series'" class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-3">
            <div>
              <p class="text-xs font-semibold text-flixer-text">Series Episode Ordering</p>
              <p class="text-[11px] text-flixer-muted">Choose how episodes are matched and ordered on save.</p>
            </div>
            <select v-model="episodeOrder" :class="inputClass" class="w-52">
              <option value="aired">Aired Order (Default)</option>
              <option value="dvd">DVD Order</option>
              <option value="absolute">Absolute Order</option>
            </select>
          </div>

          <div v-if="childSeasons.length" class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="s in childSeasons"
                :key="s.id"
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition"
                :class="activeSeasonId === s.id
                  ? 'border-flixer-accent/60 bg-flixer-primary/20 text-flixer-text'
                  : reviewSeasonIds.has(s.id)
                    ? 'border-amber-400/50 bg-amber-500/10 text-amber-200 hover:text-white'
                    : 'border-flixer-border/60 bg-flixer-background/40 text-flixer-muted hover:text-flixer-text'"
                @click="selectSeason(s.id)"
              >
                <span>{{ s.seasonNumber === 0 ? 'Specials' : s.seasonNumber !== null ? `Season ${s.seasonNumber}` : s.title }}</span>
                <span v-if="reviewSeasonIds.has(s.id)" class="size-1.5 rounded-full bg-amber-400" title="Contains items to review" />
              </button>
            </div>
            <Button
              v-if="activeSeasonId"
              type="button"
              class="h-auto shrink-0 rounded border border-flixer-border bg-flixer-surface px-2.5 py-1 text-xs font-semibold text-flixer-text hover:bg-white/10"
              @click="openChildItem(activeSeasonId)"
            >
              Edit Season →
            </Button>
          </div>

          <p v-if="loadingChildren" class="text-xs text-flixer-muted">Loading items…</p>
          <p v-else-if="!childEpisodes.length" class="text-xs text-flixer-muted">No child items found.</p>
          <ul v-else class="max-h-80 space-y-1.5 overflow-y-auto">
            <li
              v-for="ep in childEpisodes"
              :key="ep.id"
              class="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
              :class="itemNeedsReview(ep) ? 'border-amber-400/50 bg-amber-500/10' : 'border-flixer-border/70 bg-flixer-background/50'"
            >
              <div class="min-w-0">
                <p class="flex items-center gap-1.5 truncate text-sm font-medium text-flixer-text">
                  <span v-if="ep.seasonNumber !== null && ep.episodeNumber !== null" class="font-mono text-xs text-flixer-muted">S{{ String(ep.seasonNumber).padStart(2, '0') }}E{{ String(ep.episodeNumber).padStart(2, '0') }}</span>
                  <span v-else-if="ep.episodeNumber !== null" class="font-mono text-xs text-flixer-muted">#{{ ep.episodeNumber }}</span>
                  <span class="truncate">{{ ep.title }}</span>
                  <StatusPill v-if="itemNeedsReview(ep)" tone="warn">{{ ep.matchConfidence || 'unknown' }}</StatusPill>
                </p>
                <p class="truncate text-xs text-flixer-muted">{{ ep.matchConfidence || 'unknown' }}<template v-if="itemNeedsReview(ep) && ep.matchEvidence"> · {{ ep.matchEvidence }}</template> — {{ ep.path }}</p>
              </div>
              <Button type="button" class="h-auto shrink-0 rounded border border-flixer-border bg-flixer-surface px-2.5 py-1 text-xs font-semibold text-flixer-text hover:bg-white/10" @click="openChildItem(ep.id)">
                Edit →
              </Button>
            </li>
          </ul>
        </section>

        <!-- Tab: Review Queue -->
        <section v-show="activeTab === 'review'" v-if="reviewChildren.length" class="rounded-lg border border-flixer-accent/40 bg-flixer-primary/10 p-4 text-sm">
          <p class="font-semibold text-flixer-accent">Items to review ({{ reviewChildren.length }})</p>
          <p class="mt-0.5 text-xs text-flixer-muted">Click any item below to inspect and fix its metadata or provider IDs.</p>
          <ul class="mt-3 max-h-80 space-y-2 overflow-y-auto">
            <li v-for="child in reviewChildren" :key="child.id" class="flex items-center justify-between gap-2 rounded-lg border border-flixer-border/70 bg-flixer-background/60 px-3 py-2">
              <div class="min-w-0">
                <p class="truncate font-medium text-flixer-text">
                  <span v-if="child.seasonNumber !== null && child.episodeNumber !== null" class="mr-1.5 font-mono text-xs text-flixer-muted">S{{ String(child.seasonNumber).padStart(2, '0') }}E{{ String(child.episodeNumber).padStart(2, '0') }}</span>
                  {{ child.title }}
                </p>
                <p class="truncate text-xs text-flixer-muted">
                  {{ child.matchConfidence || 'unknown' }} · {{ child.matchEvidence || 'needs review' }} — {{ child.path }}
                </p>
              </div>
              <Button type="button" class="h-auto shrink-0 rounded border border-flixer-border bg-flixer-surface px-2.5 py-1 text-xs font-semibold text-flixer-text hover:bg-white/10" @click="openChildItem(child.id)">
                Review →
              </Button>
            </li>
          </ul>
        </section>

        <!-- Tab: Provider IDs -->
        <section v-show="activeTab === 'ids'" :aria-label="t('admin.media.providerIds')" class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="text-sm font-semibold text-flixer-text">{{ t('admin.media.providerIds') }}</h3>
              <p class="text-xs text-flixer-muted">Changing provider IDs automatically triggers a priority re-match on save.</p>
            </div>
            <div class="flex items-center gap-2">
              <Button type="button" class="h-auto rounded border border-flixer-border bg-transparent px-2.5 py-1 text-xs font-semibold text-flixer-muted hover:text-flixer-text" @click="showAllProviders = !showAllProviders">
                {{ showAllProviders ? 'Relevant only' : 'Show all' }}
              </Button>
              <Input v-model="newProviderName" type="text" maxlength="32" :aria-label="t('admin.media.providerIdName')" :placeholder="t('admin.media.providerIdName')" :class="inputClass" class="w-36 py-1 text-xs" @keydown.enter.prevent="addProviderField" />
              <UiButton type="button" variant="secondary" size="xs" @click="addProviderField">{{ t('admin.media.addProviderId') }}</UiButton>
            </div>
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            <label v-for="provider in providerFields" :key="provider" class="flex flex-col gap-1 text-xs text-flixer-muted">
              <span class="uppercase tracking-wider">{{ provider === 'flixer' ? 'FlixerDB' : provider }}</span>
              <Input v-model="providerIds[provider]" type="text" maxlength="256" :aria-label="`${t('admin.media.providerIds')} ${provider}`" :class="inputClass" />
            </label>
          </div>
        </section>

        <!-- Tab: Images -->
        <section v-show="activeTab === 'images'" :aria-label="t('admin.media.images')" class="space-y-3">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <h3 class="text-sm font-semibold text-flixer-text">{{ t('admin.media.images') }}</h3>
            <div class="flex items-center gap-2">
              <UiSelect
                v-model="newImageType"
                size="sm"
                class="w-36 shrink-0"
                :aria-label="t('admin.media.imageType')"
                :options="MEDIA_IMAGE_TYPES.map((option) => ({ value: option, label: t(`admin.media.imageTypes.${option}`) }))"
              />
              <UiFileTrigger size="sm" :accept="ACCEPTED_IMAGES" :disabled="imageBusy || loadingImageTarget || !activeImageItem" :label="t('admin.media.addImage')" @change="onFileChosen" />
            </div>
          </div>

          <div v-if="item.type === 'series' && childSeasons.length" class="flex flex-wrap gap-1.5">
            <button
              type="button"
              class="rounded-lg border px-2.5 py-1 text-xs font-semibold transition"
              :class="imageTargetId === item.id
                ? 'border-flixer-accent/60 bg-flixer-primary/20 text-flixer-text'
                : 'border-flixer-border/60 bg-flixer-background/40 text-flixer-muted hover:text-flixer-text'"
              @click="selectImageTarget(item.id)"
            >
              Series
            </button>
            <button
              v-for="s in childSeasons"
              :key="`img-${s.id}`"
              type="button"
              class="rounded-lg border px-2.5 py-1 text-xs font-semibold transition"
              :class="imageTargetId === s.id
                ? 'border-flixer-accent/60 bg-flixer-primary/20 text-flixer-text'
                : 'border-flixer-border/60 bg-flixer-background/40 text-flixer-muted hover:text-flixer-text'"
              @click="selectImageTarget(s.id)"
            >
              {{ s.seasonNumber === 0 ? 'Specials' : s.seasonNumber !== null ? `Season ${s.seasonNumber}` : s.title }}
            </button>
          </div>

          <p v-if="imageError" role="alert" class="text-xs text-red-300">{{ imageError }}</p>
          <p v-if="loadingImageTarget" class="text-xs text-flixer-muted">Loading images…</p>
          <ul v-else-if="images.length && activeImageItem" class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <li v-for="image in images" :key="`${activeImageItem.id}-${image.index}-${image.type}-${image.provider}-${image.width}`" class="flex flex-col gap-1">
              <div class="overflow-hidden rounded-lg border border-flixer-border/60 bg-white/5" :class="image.type === 'poster' ? 'aspect-[2/3]' : 'aspect-video'">
                <AuthImage v-if="image.available" :item-id="activeImageItem.id" :index="image.index" :version="activeImageItem.updatedAt" :width="480" :alt="imageLabel(image)" />
                <span v-else class="flex h-full w-full items-center justify-center px-2 text-center text-[10px] text-flixer-muted">{{ t('admin.media.imagePending') }}</span>
              </div>
              <p class="truncate text-[11px] text-flixer-muted">{{ imageLabel(image) }}</p>
              <p class="flex items-center justify-between gap-1 text-[11px] text-flixer-muted">
                <StatusPill v-if="image.manual" tone="accent">{{ t('admin.media.imageManual') }}</StatusPill>
                <span v-else class="truncate">{{ image.provider }}</span>
                <Button v-if="image.manual" type="button" :disabled="imageBusy" class="text-red-300 hover:underline disabled:opacity-50" @click="removeImage(image.index)">{{ t('admin.media.removeImage') }}</Button>
              </p>
              <p v-if="imagePath(image)" :title="imagePath(image)!" class="truncate font-mono text-[10px] text-flixer-muted/80">{{ imagePath(image) }}</p>
            </li>
          </ul>
          <p v-else class="text-xs text-flixer-muted">{{ t('admin.media.noImages') }}</p>
        </section>

        <!-- Tab: Subtitles -->
        <div v-show="activeTab === 'subtitles'">
          <SubtitlePanel v-if="hasSubtitles" :item-id="item.id" />
        </div>

        <!-- Tab: FlixerDB -->
        <section v-if="isCloudConnected" v-show="activeTab === 'flixerdb'" aria-label="FlixerDB" class="space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 class="text-sm font-semibold text-flixer-text">Pull from FlixerDB</h3>
              <p class="text-xs text-flixer-muted">Fetch metadata, provider IDs, and artwork from FlixerDB using your Flixer Cloud connection.</p>
            </div>
          </div>

          <div class="grid gap-3 rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-3.5 sm:grid-cols-[1fr_auto]">
            <label class="flex flex-col gap-1 text-xs text-flixer-muted">
              FlixerDB ID / Slug
              <Input v-model="flixerDbId" type="text" maxlength="128" placeholder="e.g. ali0zi4o" :class="inputClass" />
            </label>
            <div class="flex items-end">
              <UiButton type="button" variant="secondary" size="sm" :disabled="flixerDbLoading || flixerDbApplying" @click="fetchFromFlixerDb(false)">
                {{ flixerDbLoading ? 'Fetching…' : 'Fetch by ID' }}
              </UiButton>
            </div>

            <div class="grid gap-2 sm:col-span-2 sm:grid-cols-[1fr_7rem_auto]">
              <label class="flex flex-col gap-1 text-xs text-flixer-muted">
                Or search by Title
                <Input v-model="flixerDbTitle" type="text" maxlength="500" :class="inputClass" />
              </label>
              <label class="flex flex-col gap-1 text-xs text-flixer-muted">
                Year
                <Input
                  :model-value="flixerDbYear !== null ? String(flixerDbYear) : ''"
                  type="number"
                  min="0"
                  :class="inputClass"
                  @update:model-value="(v) => { const n = Number(v); flixerDbYear = v.trim() && Number.isFinite(n) ? n : null; }"
                />
              </label>
              <div class="flex items-end">
                <UiButton type="button" variant="outline" size="sm" :disabled="flixerDbLoading || flixerDbApplying" @click="fetchFromFlixerDb(true)">
                  Search FlixerDB
                </UiButton>
              </div>
            </div>
          </div>

          <p v-if="flixerDbError" role="alert" class="rounded border border-red-400/30 bg-red-400/10 p-3 text-xs text-red-200">{{ flixerDbError }}</p>

          <div v-if="flixerDbPreview" class="space-y-4 rounded-lg border border-flixer-border/70 bg-flixer-background/50 p-4">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h4 class="text-base font-semibold text-flixer-text">
                  {{ flixerDbPreview.title }}
                  <span v-if="flixerDbPreview.year" class="text-sm font-normal text-flixer-muted">({{ flixerDbPreview.year }})</span>
                </h4>
                <p class="mt-0.5 text-xs text-flixer-muted">
                  {{ flixerDbPreview.kind }} · FlixerDB ID: <span class="font-mono text-flixer-text">{{ flixerDbPreview.slug || flixerDbPreview.shortId }}</span>
                </p>
                <p v-if="flixerDbPreview.genres.length" class="mt-1 text-xs text-flixer-muted">{{ flixerDbPreview.genres.join(', ') }}</p>
              </div>
            </div>

            <p v-if="flixerDbPreview.overview" class="text-xs leading-5 text-flixer-text/90">{{ flixerDbPreview.overview }}</p>

            <div v-if="Object.keys(flixerDbPreview.externalIds).length" class="flex flex-wrap gap-1.5">
              <span v-for="(val, key) in flixerDbPreview.externalIds" :key="key" class="rounded border border-flixer-border/70 bg-flixer-surface px-2 py-0.5 text-[11px] text-flixer-muted">
                <span class="uppercase">{{ key }}</span>: <span class="font-mono text-flixer-text">{{ val }}</span>
              </span>
            </div>

            <div v-if="flixerDbPreview.images.length" class="grid grid-cols-3 gap-2 sm:grid-cols-6">
              <div v-for="(img, idx) in flixerDbPreview.images.slice(0, 6)" :key="idx" class="overflow-hidden rounded border border-flixer-border/60 bg-white/5">
                <img :src="img.url" :alt="img.kind" class="aspect-[2/3] w-full object-cover" loading="lazy" />
                <p class="truncate px-1.5 py-1 text-[10px] uppercase text-flixer-muted">{{ img.kind }}</p>
              </div>
            </div>

            <div v-if="flixerDbPreview.lyricsTotalCount > 0" class="rounded border border-flixer-border/60 bg-flixer-surface/60 p-3 text-xs">
              <p class="font-medium text-flixer-text">
                Lyrics on FlixerDB: {{ flixerDbPreview.lyricsAvailableCount }} / {{ flixerDbPreview.lyricsTotalCount }} track(s)
              </p>
              <pre v-if="flixerDbPreview.lyricsPreview" class="mt-2 max-h-28 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-flixer-muted">{{ flixerDbPreview.lyricsPreview }}</pre>
            </div>

            <div class="flex flex-wrap items-center gap-4 border-t border-flixer-border/60 pt-3 text-xs text-flixer-text">
              <label class="inline-flex items-center gap-1.5">
                <input v-model="flixerDbApplyMetadata" type="checkbox" class="accent-flixer-accent" />
                Update metadata
              </label>
              <label class="inline-flex items-center gap-1.5">
                <input v-model="flixerDbApplyIds" type="checkbox" class="accent-flixer-accent" />
                Update provider IDs
              </label>
              <label class="inline-flex items-center gap-1.5">
                <input v-model="flixerDbApplyImages" type="checkbox" class="accent-flixer-accent" />
                Download missing images
              </label>
              <label v-if="item.type === 'track' || item.type === 'album'" class="inline-flex items-center gap-1.5">
                <input v-model="flixerDbApplyLyrics" type="checkbox" class="accent-flixer-accent" />
                Pull lyrics
              </label>
              <UiButton type="button" variant="primary" size="sm" class="ml-auto" :disabled="flixerDbApplying" @click="applyFromFlixerDb">
                {{ flixerDbApplying ? 'Updating…' : 'Pull & Update from FlixerDB' }}
              </UiButton>
            </div>
          </div>
        </section>

        <!-- Tab: Source & Tools -->
        <div v-show="activeTab === 'source'" class="space-y-4">
          <dl class="grid gap-2 rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-3.5 text-xs text-flixer-muted">
            <div class="flex gap-2">
              <dt class="font-semibold">{{ t('admin.media.path') }}:</dt>
              <dd class="min-w-0 break-all font-mono text-flixer-text">{{ item.path }}</dd>
            </div>
            <div v-if="item.childCount > 0">{{ t('admin.media.children', { count: item.childCount }) }}</div>
          </dl>

          <section v-if="item.type === 'movie' || item.type === 'series'" class="rounded-lg border border-flixer-border p-4 text-sm">
            <h3 class="font-semibold">{{ t('admin.media.recoverTitle') }}</h3>
            <p class="mt-1 text-xs leading-5 text-flixer-muted">{{ t('admin.media.recoverDescription') }}</p>
            <UiButton type="button" variant="secondary" size="xs" :disabled="recoveryBusy" class="mt-3" @click="recoverSources">
              {{ t('admin.media.recoverAction') }}
            </UiButton>
          </section>
        </div>

        <p v-if="saveError" role="alert" class="text-sm text-red-300">{{ saveError }}</p>
      </form>

      <div class="flixer-modal-actions mt-5 flex shrink-0 justify-end gap-2">
        <UiButton v-if="hasChapterEditor" type="button" variant="secondary" size="sm" class="mr-auto" @click="openChapters">{{ t('mediaItem.manageChapters') }}</UiButton>
        <UiButton v-if="item" type="submit" form="media-item-form" variant="primary" size="sm" :disabled="!canSave">{{ t('admin.media.save') }}</UiButton>
        <UiButton type="button" variant="secondary" size="sm" @click="changed ? confirm(true) : close()">{{ t('admin.media.cancel') }}</UiButton>
      </div>
    </ModalContent>
  </ModalRoot>
</template>
