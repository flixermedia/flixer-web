<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { artworkAccentEnabled, brandName, setArtworkAccent, setLibraryAccent } from '../composables/useAppearance'
import { accentFromBlob } from '../composables/artworkAccent'
import { openModal } from '@kolirt/vue-modal'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import RemotePlaybackModal from '../components/player/RemotePlaybackModal.vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { fetchHomeImage, getItemDetail, getItemPlaybackInfo, getItemTrailer, getTrickplay, getWatchProgress, setItemWatched, type ItemDetail, type ItemSummary, type LyricsStatus, type Trickplay } from '../api'
import LyricsSyncModal from '../components/admin/LyricsSyncModal.vue'
import MediaChapterModal from '../components/admin/MediaChapterModal.vue'
import MediaItemModal from '../components/admin/MediaItemModal.vue'
import SubtitleModal from '../components/admin/SubtitleModal.vue'
import EpisodeTrickplayThumb from '../components/media/EpisodeTrickplayThumb.vue'
import ClampedText from '../components/ui/ClampedText.vue'
import PersonAvatar from '../components/ui/PersonAvatar.vue'
import Skeleton from '../components/ui/Skeleton.vue'
import MediaRow from '../components/home/MediaRow.vue'
import { thumbnailStyle } from '../composables/trickplay.ts'
import MobileTabBar from '../components/home/MobileTabBar.vue'
import { useVideoOverlay } from '../composables/useVideoOverlay'
import MusicBanner from '../components/ui/MusicBanner.vue'
import PluginSlotHost from '../components/plugins/PluginSlotHost.vue'
import AuthImage from '../components/ui/AuthImage.vue'
import InfiniteScrollSentinel from '../components/ui/InfiniteScrollSentinel.vue'
import FavoriteToggle from '../components/ui/FavoriteToggle.vue'
import { useWindowedList } from '../composables/useWindowedList'
import { useParty } from '../composables/useParty'
import { notify } from '../composables/notify'
import AddToPlaylistModal from '../components/AddToPlaylistModal.vue'
import AddToVideoCollectionModal from '../components/AddToVideoCollectionModal.vue'
import { getMobileTabs } from '../composables/homeNav'
import { useAudioPlayer, type QueueTrack } from '../composables/useAudioPlayer'
import { useOfflineDownloads, type DownloadQuality, type OfflineItemInput } from '../composables/useOfflineDownloads'
import DownloadQualityModal from '../components/DownloadQualityModal.vue'
import type { RemoteCastItem } from '../composables/useRemotePlayback'
import { describeRequestError, useProfile } from '../composables/useProfile'
import { useAccess } from '../composables/useAccess'
import { lockOf, openOffers, refreshLocks, requestLock, usePayments } from '../composables/usePayments'
import { usePaymentFormat } from '../composables/usePaymentFormat'
import { getOffers, rentalRemainingMs, type Offers } from '../api'
import { catchError } from '../utils/catchError'
import { useThemeMusic } from '../composables/useThemeMusic'
import { useFlixerDjAccess } from '../composables/useFlixerDjAccess'
import { fetchCachedImageBlob } from '../composables/imageBlobCache'
import { limitedImageLoad } from '../composables/imageQueue'
import IssueReportModal from '../components/issues/IssueReportModal.vue'
import TrailerModal from '../components/media/TrailerModal.vue'
import { useIssueReportsConfig } from '../composables/useIssueReportsConfig'
import { getWatchLaterIds, setWatchLater } from '../api/userMedia'
import { useVideoQueue } from '../composables/useVideoQueue'
import { isTvMode } from '../platform/tvMode'

const { t, te } = useI18n()
const { requestUnlock, refresh: refreshAccess, canUnlock } = useAccess()
const route = useRoute()
const router = useRouter()
const issueReports = useIssueReportsConfig()
void issueReports.load()
const { profile } = useProfile()
const isAdmin = computed(() => profile.value?.role === 'admin')
const mobileTabs = computed(getMobileTabs)
const actionMenuOpen = ref(false)
const actionMenuRoot = ref<HTMLDivElement | null>(null)
const actionMenuButton = ref<{ $el?: HTMLElement } | HTMLButtonElement | null>(null)
function getActionMenuTriggerEl(): HTMLElement | null {
  if (!actionMenuButton.value) return null
  return actionMenuButton.value instanceof HTMLElement ? actionMenuButton.value : (actionMenuButton.value.$el ?? null)
}
const actionMenuPanel = ref<HTMLDivElement | null>(null)
const actionMenuPosition = ref({ top: '0px', left: '0px' })
const actionMenuItemClass = 'flex min-h-10 w-full items-center gap-3 rounded px-3 py-2 text-left text-sm text-flixer-text hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:cursor-not-allowed disabled:opacity-50'

const item = ref<ItemDetail | null>(null)
const payments = usePayments()
const { countdown } = usePaymentFormat()
const paymentLock = computed(() => lockOf(item.value?.id))
const rentalNow = ref(Date.now())
const rentalMs = computed(() => rentalRemainingMs(paymentLock.value?.rentalEndsAt, rentalNow.value))
const rentalTimer = setInterval(() => {
  rentalNow.value = Date.now()
  if (paymentLock.value?.rentalEndsAt && rentalMs.value === 0) refreshLocks()
}, 30_000)
onBeforeUnmount(() => clearInterval(rentalTimer))
const paywalled = computed(() => payments.active.value && paymentLock.value?.locked === true)
const lockOffers = ref<Offers | null>(null)
watch(
  [() => item.value?.id, paywalled],
  async ([id, locked]) => {
    lockOffers.value = null
    if (id && locked) lockOffers.value = await getOffers(id).catch(() => null)
  },
  { immediate: true },
)
// Names the paywall button after what the viewer can actually do: rent, buy, or the generic unlock when only plans apply.
const unlockLabel = computed(() => {
  const products = lockOffers.value?.products ?? []
  const rent = products.some((product) => product.kind === 'rent')
  const buy = products.some((product) => product.kind === 'buy')
  return rent && buy ? t('payments.lock.rentOrBuy') : rent ? t('payments.lock.rent') : buy ? t('payments.lock.buy') : t('payments.lock.unlock')
})
watch(
  () => item.value?.id,
  (id) => {
    if (id) requestLock(id)
  },
  { immediate: true },
)
const { canUseDj, openFlixerDj } = useFlixerDjAccess()
const themeMusic = useThemeMusic(
  computed(() => item.value?.id),
  computed(() => item.value !== null && ['movie', 'series'].includes(item.value.type) && item.value.hasTheme !== false),
)
const isLoading = ref(true)
const failure = ref<'missing' | 'error' | 'locked' | null>(null)
const activeSeason = ref(0)

const isShow = computed(() => item.value?.type === 'series')
const isPortraitOnly = computed(() => item.value !== null && item.value.backdrop === null)
const seasons = computed(() => (isShow.value ? (item.value?.children ?? []) : []))
const episodes = computed<ItemSummary[]>(() => {
  if (!item.value) return []
  if (isShow.value) return seasons.value[activeSeason.value]?.episodes ?? []
  return item.value.children
})
const {
  visibleItems: visibleEpisodes,
  hasMore: hasMoreEpisodes,
  setSentinel: setEpisodesSentinel,
  reset: resetEpisodes,
} = useWindowedList(episodes, 36)
watch(activeSeason, resetEpisodes)
const chapters = computed(() => item.value?.chapters ?? [])
const {
  visibleItems: visibleChapters,
  hasMore: hasMoreChapters,
  setSentinel: setChaptersSentinel,
} = useWindowedList(chapters, 36)
const listTitle = computed(() => {
  if (!item.value) return ''
  if (item.value.type === 'album') return t('mediaItem.tracks')
  return t('mediaItem.episodes')
})
const ratings = computed(() => Object.entries(item.value?.ratings ?? {}).filter(([, value]) => Number.isFinite(value) && value > 0))
const PLAYABLE = ['movie', 'episode', 'video']
const WATCH_LATER_TYPES = ['movie', 'series', 'season', 'episode', 'video']
const canWatchLater = computed(() => !!item.value && WATCH_LATER_TYPES.includes(item.value.type))
const videoOverlay = useVideoOverlay()
const videoQueue = useVideoQueue()
const savedForLater = ref(false)
const savingForLater = ref(false)
watch(() => item.value?.id, async (id) => {
  savedForLater.value = false
  if (!id) return
  try {
    const ids = await getWatchLaterIds()
    if (item.value?.id === id) savedForLater.value = ids.includes(id)
  } catch (error) {
    if (item.value?.id === id) notify.error(describeRequestError(error, t('userMedia.error')))
  }
})
async function toggleWatchLater() {
  const id = item.value?.id
  if (!id || savingForLater.value) return
  savingForLater.value = true
  try {
    const next = !savedForLater.value
    await setWatchLater(id, next)
    if (item.value?.id === id) savedForLater.value = next
  } catch (error) {
    notify.error(describeRequestError(error, t('userMedia.error')))
  } finally {
    savingForLater.value = false
  }
}
async function queueVideo() {
  const target = playTarget.value
  if (!target) return
  try {
    await videoQueue.add(target.id)
    notify.info(t('userMedia.queueAdded'))
  } catch (error) {
    notify.error(describeRequestError(error, t('userMedia.error')))
  }
}
function addToVideoCollection() {
  const current = item.value
  if (current) void openModal(AddToVideoCollectionModal, { props: { itemId: current.id, title: current.title } }).catch(() => undefined)
}
const canManageSubtitles = computed(() => isAdmin.value && item.value !== null && PLAYABLE.includes(item.value.type))
const canManageChapters = computed(() => isAdmin.value && item.value !== null && PLAYABLE.includes(item.value.type))
function manageSubtitles() {
  if (!item.value) return
  void openModal(SubtitleModal, { props: { itemId: item.value.id, title: item.value.title } }).catch(() => undefined)
}
async function manageMedia() {
  const current = item.value
  if (!current) return
  const result = await openModal<boolean | 'chapters'>(MediaItemModal, { props: { itemId: current.id } }).catch(() => false)
  if (result === 'chapters') {
    await openModal<boolean>(MediaChapterModal, { props: { itemId: current.id } }).catch(() => false)
    await load(current.id)
  } else if (result) {
    await load(current.id)
  }
}
function manageChapters() {
  if (!item.value) return
  void openModal<boolean>(MediaChapterModal, { props: { itemId: item.value.id } }).catch(() => false)
}
async function openLyricsSync(track: { id: string; title: string }) {
  const status = await openModal<LyricsStatus | null>(LyricsSyncModal, { props: { itemId: track.id, title: track.title } }).catch(() => null)
  if (status && item.value) {
    await load(item.value.id)
  }
}
const showTitle = computed(() => {
  const current = item.value
  if (!current) return null
  if (current.type === 'series') return current.title
  return current.series?.title ?? (current.parent?.type === 'series' ? current.parent.title : null)
})
function playerTitle(entry: { title: string; seasonNumber: number | null; episodeNumber: number | null }, seasonNumber = entry.seasonNumber) {
  if (!showTitle.value) return entry.title
  const code = seasonNumber !== null && entry.episodeNumber !== null ? `S${seasonNumber}E${entry.episodeNumber}` : ''
  return [showTitle.value, code, entry.title].filter(Boolean).join(' · ')
}
// A series plays its first episode.
const selectedSourceIndex = ref(0)
const availableSources = computed(() => item.value?.sources ?? [])
const selectedSource = computed(() => availableSources.value[selectedSourceIndex.value] ?? null)
watch(() => item.value?.id, () => {
  selectedSourceIndex.value = 0
})

const playTarget = computed<{ id: string; title: string } | null>(() => {
  const current = item.value
  if (!current) return null
  if (PLAYABLE.includes(current.type)) {
    const targetId = selectedSource.value?.itemId || current.id
    return { id: targetId, title: playerTitle(current) }
  }
  if (current.type === 'series') {
    const season = current.children.find((entry) => (entry.episodes?.length ?? 0) > 0)
    const first = season?.episodes?.[0]
    return first ? { id: first.id, title: playerTitle(first, first.seasonNumber ?? season?.seasonNumber ?? null) } : null
  }
  return null
})

const remoteCastItem = computed<RemoteCastItem | null>(() => {
  const current = item.value
  if (!current) return null
  if (playTarget.value) {
    return { kind: 'video', itemId: playTarget.value.id, title: playTarget.value.title }
  }
  if (current.type === 'album' && current.children.length > 0 && current.children.length <= 200) {
    return { kind: 'audio', tracks: current.children.map((track) => queueTrack(track, current)), startIndex: 0 }
  }
  if (current.type === 'track') return { kind: 'audio', tracks: [queueTrack(current, current)], startIndex: 0 }
  return null
})

function castItem() {
  const cast = remoteCastItem.value
  if (!cast || paywalled.value) return
  void openModal<void>(RemotePlaybackModal, { props: { cast } }).catch(() => undefined)
}
function play(target: { id: string; title: string; startAt?: number }) {
  themeMusic.stop()
  videoOverlay.play(target)
}

const trailerLoading = ref(false)
async function playTrailer() {
  const current = item.value
  if (!current || trailerLoading.value) return
  trailerLoading.value = true
  try {
    const [error, trailer] = await catchError(getItemTrailer(current.id))
    if (item.value?.id !== current.id) return
    if (error) {
      notify.error(describeRequestError(error, t('mediaItem.trailerError')), error)
      return
    }
    if (!trailer) {
      notify.info(t('mediaItem.trailerUnavailable'))
      return
    }
    themeMusic.stop()
    if (isTvMode.value && trailer.streamUrl) {
      videoOverlay.play({ id: current.id, title: trailer.name, autoplay: false, trailer: { streamUrl: trailer.streamUrl } })
      return
    }
    await openModal(TrailerModal, { props: { trailer } }).catch(() => undefined)
  } finally {
    trailerLoading.value = false
  }
}

const audioPlayer = useAudioPlayer()
const isAlbum = computed(() => item.value?.type === 'album' || item.value?.type === 'audiobook')
const isTrack = computed(() => item.value?.type === 'track')
const isBook = computed(() => item.value?.type === 'book')
const hasCompanionAudiobook = computed(() => isBook.value && Boolean(item.value?.audiobookId))
const isSingleAudiobook = computed(() => item.value?.type === 'audiobook' && item.value.children.length === 0)
const isMusic = computed(() => isAlbum.value || isTrack.value)
const usesBanner = computed(() => isMusic.value && item.value !== null && item.value.backdrop === null)
const FAVORITABLE = ['movie', 'series', 'album', 'track', 'book', 'audiobook', 'video']
const canFavorite = computed(() => !!item.value && FAVORITABLE.includes(item.value.type))
const canReportIssue = computed(() => !isAdmin.value && issueReports.enabled.value && !!item.value)
async function reportIssue() {
  const current = item.value
  if (!current) return
  const report = await openModal<import('../api').IssueReport>(IssueReportModal, {
    props: { mediaItemId: current.id, mediaTitle: current.title },
  }).catch(() => null)
  if (report) void router.push({ name: 'issues', params: { id: report.id } })
}

function closeActionMenu() {
  actionMenuOpen.value = false
}

async function toggleActionMenu() {
  if (actionMenuOpen.value) {
    closeActionMenu()
    return
  }
  actionMenuOpen.value = true
  await nextTick()
  const trigger = getActionMenuTriggerEl()
  const panel = actionMenuPanel.value
  if (!trigger || !panel) {
    closeActionMenu()
    return
  }
  const triggerRect = trigger.getBoundingClientRect()
  const panelRect = panel.getBoundingClientRect()
  const gutter = 8
  const left = Math.max(gutter, Math.min(triggerRect.right - panelRect.width, window.innerWidth - panelRect.width - gutter))
  const below = triggerRect.bottom + gutter
  const top = below + panelRect.height <= window.innerHeight - gutter
    ? below
    : Math.max(gutter, triggerRect.top - panelRect.height - gutter)
  actionMenuPosition.value = { top: `${top}px`, left: `${left}px` }
}

function onActionMenuPointerDown(event: PointerEvent) {
  const target = event.target as Node
  if (actionMenuOpen.value && !actionMenuRoot.value?.contains(target) && !actionMenuPanel.value?.contains(target)) closeActionMenu()
}

function onActionMenuKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !actionMenuOpen.value) return
  closeActionMenu()
  getActionMenuTriggerEl()?.focus()
}

function onActionMenuScroll(event: Event) {
  if (!actionMenuPanel.value?.contains(event.target as Node)) closeActionMenu()
}

function onActionMenuResize() {
  closeActionMenu()
}

onMounted(() => {
  document.addEventListener('pointerdown', onActionMenuPointerDown)
  document.addEventListener('keydown', onActionMenuKeydown)
  document.addEventListener('scroll', onActionMenuScroll, true)
  window.addEventListener('resize', onActionMenuResize)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onActionMenuPointerDown)
  document.removeEventListener('keydown', onActionMenuKeydown)
  document.removeEventListener('scroll', onActionMenuScroll, true)
  window.removeEventListener('resize', onActionMenuResize)
})

const party = useParty()
const partyItemId = computed(() => (isTrack.value ? (item.value?.id ?? null) : (playTarget.value?.id ?? null)))
const partyBusy = ref(false)
async function startParty() {
  const id = partyItemId.value
  if (!id || partyBusy.value) return
  partyBusy.value = true
  try {
    const [error, started] = await catchError(party.start(id))
    if (error) {
      notify.error(t('party.startFailed'))
      return
    }
    if (!started) return
    if (isTrack.value) await playTrackPage()
    else if (playTarget.value) play(playTarget.value)
  } finally {
    partyBusy.value = false
  }
}
function addToPlaylist(id: string, title: string, album = false) {
  void openModal(AddToPlaylistModal, { props: { itemId: id, title, album } }).catch(() => undefined)
}
// Tracks have no artwork of their own, so they show their album's cover.
const trackAlbumArt = ref<{ itemId: string; index: number; version: string } | null>(null)
const seasonPosterArt = ref<{ itemId: string; index: number; version: string } | null>(null)
const cover = computed(() => {
  const current = item.value
  if (!current) return null
  if (current.type === 'track') return trackAlbumArt.value
  return current.poster !== null ? { itemId: current.id, index: current.poster, version: current.updatedAt } : null
})
const poster = computed(() => {
  const current = item.value
  if (!current) return null
  if (current.type === 'series') {
    const season = seasons.value[activeSeason.value]
    if (season?.poster !== null && season?.poster !== undefined) {
      return { itemId: season.id, index: season.poster, version: season.updatedAt }
    }
  }
  if (current.poster !== null) return { itemId: current.id, index: current.poster, version: current.updatedAt }
  return current.type === 'episode' ? seasonPosterArt.value : null
})
// A library can have its own accent colour, and a theme can tint the page from the artwork being shown.
watch(
  () => (item.value as { libraryId?: string } | null)?.libraryId ?? null,
  (libraryId) => setLibraryAccent(libraryId),
  { immediate: true },
)
watch(
  [poster, artworkAccentEnabled],
  async ([art, enabled]) => {
    if (!art || !enabled) return setArtworkAccent(null)
    const color = await fetchHomeImage(art.itemId, art.index, 96, art.version).then(accentFromBlob, () => null)
    if (poster.value?.itemId === art.itemId && poster.value.index === art.index) setArtworkAccent(color)
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  setLibraryAccent(null)
  setArtworkAccent(null)
})

function preloadSeasonPosters(series: ItemDetail) {
  if (series.type !== 'series') return
  const width = Math.ceil(320 * Math.min(window.devicePixelRatio || 1, 2))
  for (const season of series.children) {
    if (season.poster === null) continue
    const index = season.poster
    const cacheKey = JSON.stringify(['library', season.id, index, width, season.updatedAt])
    void (async () => {
      const [error] = await catchError(
        fetchCachedImageBlob(
          cacheKey,
          () => limitedImageLoad(() => fetchHomeImage(season.id, index, width, season.updatedAt).catch(() => fetchHomeImage(season.id, index, width, season.updatedAt)), { low: true }),
          season.updatedAt,
        ),
      )
      if (error) return // AuthImage retries the request if this season is selected.
    })()
  }
}
function queueTrack(track: { id: string; title: string }, album: ItemDetail): QueueTrack {
  const isAb = album.type === 'audiobook' || album.type === 'book'
  return {
    id: track.id,
    title: isAb ? normalizeAudiobookChapterTitle(track.title) : track.title,
    artist: album.artist,
    artistId: album.artistId,
    album: album.title,
    albumId: album.id,
    art: album.poster !== null ? { itemId: album.id, index: album.poster, version: album.updatedAt } : null,
    isAudiobook: isAb,
  }
}
async function playAlbum(startId?: string) {
  const album = item.value
  if (!album) return
  const isAb = album.type === 'audiobook' || (album.type === 'book' && Boolean(album.audiobookId))
  const audiobookId = album.type === 'book' && album.audiobookId ? album.audiobookId : album.id
  const targetRef = album.type === 'book' && album.audiobookId ? { ...album, id: album.audiobookId } : album
  const tracks =
    album.children.length === 0
      ? [queueTrack(targetRef, targetRef)]
      : album.children.map((track) => queueTrack(track, targetRef))

  let startIndex = startId ? Math.max(0, tracks.findIndex((track) => track.id === startId)) : 0
  let startAt = 0
  if (isAb && !startId) {
    const [, progress] = await catchError(getWatchProgress(audiobookId))
    if (progress?.locator) {
      try {
        const parsed = JSON.parse(progress.locator) as { trackId?: string; positionSeconds?: number }
        if (parsed.trackId) {
          const idx = tracks.findIndex((t) => t.id === parsed.trackId)
          if (idx >= 0) startIndex = idx
        }
        if (typeof parsed.positionSeconds === 'number' && Number.isFinite(parsed.positionSeconds) && parsed.positionSeconds > 0) {
          startAt = parsed.positionSeconds
        }
      } catch {
        // Ignore malformed locator
      }
    } else if (progress && progress.positionSeconds > 0 && tracks.length === 1) {
      startAt = progress.positionSeconds
    }
  }
  audioPlayer.playQueue(tracks, startIndex, startAt)
}
function normalizeAudiobookChapterTitle(title: string): string {
  return (
    title
      .replace(/^\d{1,3}(?:-\d{1,3})?[\s._-]+/, '')
      .replace(/\s+(?:part|pt\.?)\s*\d+$/i, '')
      .replace(/(?:\s+|(?<=\d))[A-Z]$/, '')
      .trim() || title
  )
}
const audiobookChapters = computed(() => {
  const current = item.value
  if (!current || (current.type !== 'book' && current.type !== 'audiobook') || current.children.length === 0) return []
  const groups: Array<{ id: string; title: string; runtimeMinutes: number }> = []
  for (const track of current.children) {
    const label = normalizeAudiobookChapterTitle(track.title)
    const prev = groups[groups.length - 1]
    if (prev && prev.title.toLowerCase() === label.toLowerCase()) {
      prev.runtimeMinutes += track.runtimeMinutes ?? 0
    } else {
      groups.push({ id: track.id, title: label, runtimeMinutes: track.runtimeMinutes ?? 0 })
    }
  }
  return groups
})
function openBookReader() {
  if (!item.value) return
  void router.push({ name: 'book-reader', params: { id: item.value.id } })
}
// A track page queues its whole album, starting at that track.
async function playTrackPage() {
  const track = item.value
  if (!track) return
  if (track.parent?.type === 'album') {
    const [error, album] = await catchError(getItemDetail(track.parent.id))
    if (!error) {
      const tracks = album.children.map((entry) => queueTrack(entry, album))
      const start = tracks.findIndex((entry) => entry.id === track.id)
      if (start >= 0) return audioPlayer.playQueue(tracks, start)
    }
    // Fall through to playing the single track if the album request failed.
  }
  audioPlayer.playQueue([queueTrack(track, track)])
}
const quality = computed(() => {
  const tech = item.value?.technical
  if (!tech) return []
  const resolution = tech.height ? `${tech.height}p` : null
  return [resolution, tech.hdr, tech.videoCodec?.toUpperCase(), tech.audioCodec?.toUpperCase(), tech.container?.toUpperCase()].filter((value): value is string => !!value)
})

// Chapter cards borrow the seek-preview sheets; without them the cards stay plain.
const trickplay = shallowRef<Trickplay | null>(null)
const CHAPTER_THUMB_WIDTH = 256

watch(
  () => (item.value && PLAYABLE.includes(item.value.type) && item.value.chapters?.length > 0 ? item.value.id : null),
  async (id) => {
    trickplay.value = null
    if (!id) return
    const [playbackError, playback] = await catchError(getItemPlaybackInfo(id))
    if (playbackError) return // Cards fall back to a plain background.
    const [trickplayError, loaded] = await catchError(getTrickplay(playback.mediaSource.streamUrl))
    if (trickplayError) return // Cards fall back to a plain background.
    if (item.value?.id === id) trickplay.value = loaded
  },
  { immediate: true },
)

function chapterThumbStyle(startMs: number) {
  const sheets = trickplay.value
  if (!sheets) return {}
  return thumbnailStyle(sheets, startMs / 1000 + 1, CHAPTER_THUMB_WIDTH)
}

function chapterTime(ms: number) {
  const total = Math.floor(ms / 1000)
  const hours = Math.floor(total / 3600)
  const rest = String(Math.floor((total % 3600) / 60)).padStart(hours > 0 ? 2 : 1, '0')
  const seconds = String(total % 60).padStart(2, '0')
  return hours > 0 ? `${hours}:${rest}:${seconds}` : `${rest}:${seconds}`
}

function runtime(minutes: number | null) {
  if (!minutes) return ''
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return hours > 0 ? `${hours}h ${rest}m` : `${rest}m`
}

function seasonLabel(season: ItemSummary) {
  return season.seasonNumber === 0 ? t('mediaItem.specials') : t('mediaItem.season', { number: season.seasonNumber ?? '?' })
}

function episodeLabel(episode: ItemSummary) {
  const number = episode.episodeNumber
  return number === null ? episode.title : `${number}. ${episode.title}`
}

const WATCHABLE = ['movie', 'episode', 'video']
const canMarkWatched = computed(() => item.value !== null && [...WATCHABLE, 'series'].includes(item.value.type))
const offlineDownloads = useOfflineDownloads()
const canDownloadItem = computed(() => {
  if (!item.value || paywalled.value || isTvMode.value) return false
  return ['movie', 'episode', 'video', 'track', 'album', 'season', 'series'].includes(item.value.type)
})
const downloadTargetId = computed(() => playTarget.value?.id ?? item.value?.id ?? '')
const downloadTask = computed(() => (downloadTargetId.value ? offlineDownloads.taskFor(downloadTargetId.value) : null))
const batchDownloadStats = computed(() => {
  const current = item.value
  if (!current) return null
  if (current.type === 'series') {
    const active = offlineDownloads.activeTasks.value.filter((t) => t.item.seriesId === current.id).length
    const done = offlineDownloads.offlineItems.value.filter((i) => i.seriesId === current.id).length
    return active > 0 || done > 0 ? { total: active + done, active, done } : null
  }
  if ((current.type !== 'album' && current.type !== 'season') || current.children.length === 0) return null
  const childIds = current.children.map((c) => c.id)
  const active = childIds.filter((id) => offlineDownloads.taskFor(id) !== null).length
  const done = childIds.filter((id) => offlineDownloads.isDownloaded(id)).length
  return { total: childIds.length, active, done }
})
const isItemDownloaded = computed(() => {
  if (batchDownloadStats.value) return batchDownloadStats.value.done === batchDownloadStats.value.total
  return downloadTargetId.value ? offlineDownloads.isDownloaded(downloadTargetId.value) : false
})
const isDownloadingItem = computed(() => {
  if (batchDownloadStats.value) return batchDownloadStats.value.active > 0
  return downloadTask.value !== null && downloadTask.value.status !== 'failed'
})
function formatDownloadLabel(): string {
  if (batchDownloadStats.value && batchDownloadStats.value.active > 0) {
    return `${batchDownloadStats.value.done}/${batchDownloadStats.value.total}`
  }
  const task = downloadTask.value
  if (task) {
    if (task.status === 'failed') return t('downloads.failed')
    if (task.status === 'queued') return t('downloads.queued')
    if (task.progress >= 0) return `${task.progress}%`
    if (task.bytesLoaded > 0) return `${(task.bytesLoaded / (1024 * 1024)).toFixed(1)} MB`
    return t('downloads.downloading')
  }
  return isItemDownloaded.value ? t('downloads.downloaded') : t('downloads.download')
}

async function downloadCurrent() {
  const current = item.value
  if (!current || !canDownloadItem.value) return
  if (isDownloadingItem.value) {
    void router.push({ name: 'downloads' })
    return
  }
  if (current.type === 'album') {
    const albumArt = current.poster !== null ? { itemId: current.id, index: current.poster, version: current.updatedAt } : null
    const batch: OfflineItemInput[] = current.children.map((tr) => ({
      id: tr.id,
      type: 'track',
      title: tr.title,
      subtitle: current.artist ?? null,
      albumId: current.id,
      albumTitle: current.title,
      year: current.year,
      art: albumArt,
    }))
    offlineDownloads.enqueueBatch(batch, 'audio')
    return
  }
  if (current.type === 'season') {
    const quality = await openModal<DownloadQuality | null>(DownloadQualityModal, { group: 'default', props: { title: current.title } }).catch(() => null)
    if (!quality) return
    const seasonFallbackArt = poster.value ?? (current.poster !== null ? { itemId: current.id, index: current.poster, version: current.updatedAt } : null)
    const batch: OfflineItemInput[] = current.children.map((ep) => ({
      id: ep.id,
      type: 'episode',
      title: ep.title,
      parentId: current.id,
      seriesId: current.parent?.id ?? null,
      seriesTitle: current.parent?.title ?? null,
      seasonNumber: current.seasonNumber,
      episodeNumber: ep.episodeNumber,
      year: ep.year ?? current.year,
      art: ep.poster !== null ? { itemId: ep.id, index: ep.poster, version: ep.updatedAt } : seasonFallbackArt,
    }))
    offlineDownloads.enqueueBatch(batch, quality)
    return
  }
  if (current.type === 'series') {
    const quality = await openModal<DownloadQuality | null>(DownloadQualityModal, { group: 'default', props: { title: current.title } }).catch(() => null)
    if (!quality) return
    const seriesArt = poster.value ?? (current.poster !== null ? { itemId: current.id, index: current.poster, version: current.updatedAt } : null)
    const seasonDetails = await Promise.all(current.children.map((season) => getItemDetail(season.id).catch(() => null)))
    const batch: OfflineItemInput[] = []
    for (const season of seasonDetails) {
      if (!season) continue
      const seasonArt = season.poster !== null ? { itemId: season.id, index: season.poster, version: season.updatedAt } : seriesArt
      for (const ep of season.children) {
        batch.push({
          id: ep.id,
          type: 'episode',
          title: ep.title,
          parentId: season.id,
          seriesId: current.id,
          seriesTitle: current.title,
          seasonNumber: season.seasonNumber,
          episodeNumber: ep.episodeNumber,
          year: ep.year ?? season.year ?? current.year,
          art: ep.poster !== null ? { itemId: ep.id, index: ep.poster, version: ep.updatedAt } : seasonArt,
        })
      }
    }
    if (batch.length > 0) offlineDownloads.enqueueBatch(batch, quality)
    return
  }
  if (isItemDownloaded.value) {
    await offlineDownloads.removeOfflineItem(downloadTargetId.value)
    return
  }
  if (current.type === 'track') {
    offlineDownloads.enqueueDownload({
      id: current.id,
      type: 'track',
      title: current.title,
      subtitle: current.artist ?? null,
      albumId: current.parent?.id ?? null,
      albumTitle: current.parent?.title ?? null,
      year: current.year,
      art: current.parent ? { itemId: current.parent.id, index: 0, version: current.updatedAt } : null,
    }, 'audio')
    return
  }
  if (current.type === 'book' || current.type === 'audiobook') return
  const target = playTarget.value ?? current
  const quality = await openModal<DownloadQuality | null>(DownloadQualityModal, { group: 'default', props: { title: current.title } }).catch(() => null)
  if (!quality) return
  offlineDownloads.enqueueDownload({
    id: target.id,
    type: current.type,
    title: target.title,
    parentId: current.parent?.id ?? null,
    seriesId: current.parent?.id ?? null,
    seriesTitle: current.parent?.title ?? null,
    seasonNumber: current.seasonNumber,
    episodeNumber: current.episodeNumber,
    year: current.year,
    art: poster.value ?? (current.poster !== null ? { itemId: current.id, index: current.poster, version: current.updatedAt } : current.backdrop !== null ? { itemId: current.id, index: current.backdrop, version: current.updatedAt } : null),
  }, quality)
}
const hasPrimaryMoreActions = computed(() =>
  (canReportIssue.value && !isTvMode.value)
  || (partyItemId.value !== null && (!isTvMode.value || isTrack.value))
  || isMusic.value
  || (!isTvMode.value && canMarkWatched.value),
)
const hasMoreActions = computed(() =>
  hasPrimaryMoreActions.value || (!isTvMode.value && isAdmin.value),
)
// A series counts as watched once every episode is.
const itemWatched = computed(() => {
  const current = item.value
  if (!current) return false
  if (current.type !== 'series') return current.watched
  const all = current.children.flatMap((season) => season.episodes ?? [])
  return all.length > 0 && all.every((episode) => episode.watched)
})

async function toggleWatched(id: string, watched: boolean) {
  const previous = item.value
  // Show the change immediately and roll back if the server refuses it.
  if (previous && previous.id === id) {
    item.value = {
      ...previous,
      watched,
      children: previous.children.map((season) => (season.episodes ? { ...season, episodes: season.episodes.map((episode) => ({ ...episode, watched })) } : season)),
    }
  }
  const [updateError] = await catchError(setItemWatched(id, watched))
  if (updateError) {
    if (item.value?.id === id) item.value = previous
    return
  }
  const [loadError, fresh] = await catchError(getItemDetail(String(route.params.id)))
  if (loadError) return // The optimistic state already matches what the server accepted.
  item.value = fresh
}

let loadAbort: AbortController | undefined
onBeforeUnmount(() => loadAbort?.abort())

async function load(id: string) {
  loadAbort?.abort()
  loadAbort = new AbortController()
  const signal = loadAbort.signal
  themeMusic.stop()
  isLoading.value = true
  failure.value = null
  activeSeason.value = 0
  try {
    const [error, loaded] = await catchError(getItemDetail(id, signal))
    if ((error as { code?: string } | undefined)?.code === 'ERR_CANCELED') return
    if (error) {
      item.value = null
      failure.value = (error as { response?: { status?: number } }).response?.status === 404 ? 'missing' : 'error'
      return
    }
    // Restricted titles come back as a stub without genres, children or playback data.
    if ((loaded as { locked?: boolean }).locked || !Array.isArray(loaded.genres)) {
      item.value = null
      failure.value = 'locked'
      document.title = `${loaded.title} · ${brandName()}`
      // A successful unlock reloads the page, so only a dismissed prompt falls through to the message.
      if ((await refreshAccess())?.hasPin) void requestUnlock()
      return
    }
    item.value = loaded
    document.title = `${loaded.title} · ${brandName()}`
    preloadSeasonPosters(loaded)
    trackAlbumArt.value = null
    seasonPosterArt.value = null
    if (loaded.type === 'track' && loaded.parent?.type === 'album') {
      const albumId = loaded.parent.id
      void getItemDetail(albumId)
        .then((album) => {
          if (item.value?.id === id && album.poster !== null) trackAlbumArt.value = { itemId: album.id, index: album.poster, version: album.updatedAt }
        })
        .catch(() => undefined)
    }
    if (loaded.type === 'episode' && loaded.poster === null && loaded.parent?.type === 'season') {
      const seasonId = loaded.parent.id
      void getItemDetail(seasonId)
        .then((season) => {
          if (item.value?.id === id && season.poster !== null) seasonPosterArt.value = { itemId: season.id, index: season.poster, version: season.updatedAt }
        })
        .catch(() => undefined)
    }
  } finally {
    isLoading.value = false
  }
}

watch(
  () => route.params.id,
  (id) => {
    if (typeof id === 'string') void load(id)
  },
  { immediate: true },
)
</script>

<template>
  <div class="min-h-screen bg-flixer-background pb-24 font-sans text-flixer-text md:pb-12"
    :class="{ 'overflow-x-hidden': !isTvMode }">

    <main>
      <div v-if="isLoading" class="media-item-state page-gutter pt-32" role="status"
        :aria-label="t('mediaItem.loading')" aria-busy="true">
        <div class="flex flex-col gap-6 sm:flex-row">
          <Skeleton class="aspect-[2/3] w-40 shrink-0 rounded sm:w-56" />
          <div class="min-w-0 flex-1 space-y-3">
            <Skeleton class="h-9 w-2/3" />
            <Skeleton class="h-4 w-1/3" />
            <Skeleton class="mt-4 h-4 w-full" />
            <Skeleton class="h-4 w-full" />
            <Skeleton class="h-4 w-4/5" />
            <Skeleton class="mt-4 h-11 w-36 rounded" />
          </div>
        </div>
      </div>

      <div v-else-if="failure" class="media-item-state page-gutter pt-32">
        <h1 class="text-2xl font-semibold text-white">{{ failure === 'missing' ? t('mediaItem.notFound') : failure ===
          'locked' ? t('mediaItem.restricted') : t('mediaItem.loadError') }}</h1>
        <div class="mt-4 flex gap-3">
          <RouterLink to="/"
            class="rounded bg-white/10 px-4 py-2 text-sm font-semibold text-white transition motion-reduce:transition-none hover:bg-white/15">
            {{ t('mediaItem.backHome') }}</RouterLink>
          <Button v-if="failure === 'locked' && canUnlock" type="button"
            class="h-auto rounded border-0 bg-flixer-primary px-4 py-2 text-sm font-semibold text-white transition motion-reduce:transition-none hover:brightness-110"
            @click="requestUnlock()">{{ t('access.unlock') }}</Button>
          <Button v-if="failure === 'error'" type="button"
            class="h-auto rounded border-0 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition motion-reduce:transition-none hover:bg-white/15"
            @click="load(String(route.params.id))">{{ t('home.retry') }}</Button>
        </div>
      </div>

      <template v-else-if="item">
        <section class="relative overflow-hidden" :class="{ 'tv-media-item-hero': isTvMode }" :aria-label="item.title">
          <div v-if="item.backdrop !== null" class="absolute inset-0">
            <AuthImage scope="library" :item-id="item.id" :index="item.backdrop" :version="item.updatedAt" :blurhash="item.backdropBlurhash" :width="1600"
              alt="" img-class="size-full object-cover object-top" />
          </div>
          <MusicBanner v-else-if="isMusic" :seed="item.id" />
          <div class="absolute inset-0 bg-gradient-to-t from-flixer-background"
            :class="usesBanner ? 'via-flixer-background/10 to-transparent' : 'via-flixer-background/70 to-flixer-background/30'">
          </div>
          <div v-if="!usesBanner"
            class="absolute inset-0 bg-gradient-to-r from-flixer-background/90 via-flixer-background/40 to-transparent">
          </div>

          <div
            class="media-item-hero relative page-gutter flex flex-col gap-8 pb-10 pt-32 sm:flex-row sm:items-end sm:pt-44"
            :class="isPortraitOnly && !usesBanner ? 'bg-flixer-surface/20' : ''">
            <div v-if="isMusic"
              class="aspect-square w-40 shrink-0 overflow-hidden rounded border border-flixer-border bg-flixer-surface shadow-2xl shadow-black/60 sm:w-56">
              <AuthImage v-if="cover" scope="library" :item-id="cover.itemId" :index="cover.index"
                :version="cover.version" :width="320" :alt="item.title" />
              <span v-else
                class="grid size-full place-items-center p-4 text-center text-sm font-medium text-flixer-muted">{{
                item.title }}</span>
            </div>
            <div v-else-if="poster !== null || item.backdrop === null"
              class="aspect-[2/3] w-40 shrink-0 overflow-hidden rounded border border-flixer-border bg-flixer-surface shadow-2xl shadow-black/60 sm:w-56">
              <Transition v-if="poster" name="poster-fade" mode="out-in">
                <AuthImage :key="`${poster.itemId}:${poster.index}:${poster.version}`" scope="library"
                  :item-id="poster.itemId" :index="poster.index" :version="poster.version" :width="320"
                  :alt="item.title" />
              </Transition>
              <span v-else
                class="grid size-full place-items-center p-4 text-center text-sm font-medium text-flixer-muted">{{
                item.title }}</span>
            </div>

            <div class="min-w-0 max-w-3xl">
              <RouterLink v-if="item.parent" :to="{ name: 'media-item', params: { id: item.parent.id } }"
                class="text-sm font-medium text-flixer-accent hover:underline">{{ item.parent.title }}</RouterLink>
              <div class="flex flex-wrap items-center gap-3">
                <h1 class="mt-1 break-words text-4xl font-bold text-white drop-shadow-lg sm:text-5xl">{{ item.title }}
                </h1>
                <Button v-if="themeMusic.available.value" type="button"
                  class="mt-1 grid size-10 shrink-0 place-items-center rounded-full border border-white/20 bg-black/35 p-0 text-white/80 backdrop-blur transition motion-reduce:transition-none hover:border-white/40 hover:bg-black/55 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent"
                  :aria-label="t(themeMusic.playing.value ? 'mediaItem.themeMusicStop' : 'mediaItem.themeMusicPlay')"
                  :aria-pressed="themeMusic.playing.value"
                  :title="t(themeMusic.playing.value ? 'mediaItem.themeMusicStop' : 'mediaItem.themeMusicPlay')"
                  @click="themeMusic.toggle">
                  <Icon :icon="themeMusic.playing.value ? 'lucide:pause' : 'lucide:volume-2'" class="size-5"
                    aria-hidden="true" />
                </Button>
              </div>
              <p v-if="item.tagline" class="mt-2 text-base italic text-flixer-text/80">{{ item.tagline }}</p>

              <div class="mt-4 flex flex-wrap items-center gap-3 text-sm">
                <span class="font-medium text-white">{{ t(`home.itemType.${item.type}`) }}</span>
                <span v-if="item.year" class="text-flixer-muted">{{ item.year }}</span>
                <span v-if="item.rating" class="rounded border border-white/40 px-1.5 py-0.5 text-xs">{{ item.rating
                  }}</span>
                <span v-if="item.runtimeMinutes" class="text-flixer-muted">{{ runtime(item.runtimeMinutes) }}</span>
                <RouterLink v-if="item.artist && item.artistId" :to="{ name: 'person', params: { id: item.artistId } }"
                  class="text-flixer-muted hover:text-white hover:underline">{{ item.artist }}</RouterLink>
                <span v-for="[source, value] in ratings" :key="source" class="text-flixer-muted">{{ source.toUpperCase()
                  }} {{ value.toFixed(1) }}</span>
              </div>

              <ul v-if="item.genres.length > 0" class="mt-3 flex flex-wrap gap-2">
                <li v-for="genre in item.genres" :key="genre">
                  <RouterLink :to="{ name: 'search', query: { genre } }"
                    class="block rounded border border-white/20 bg-white/10 px-3 py-1 text-xs text-white transition hover:border-white/40 hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent">
                    {{ genre }}</RouterLink>
                </li>
              </ul>

              <ClampedText v-if="item.overview" class="mt-4" :text="item.overview" :title="item.title" clip />
              <p v-else class="mt-4 text-sm text-flixer-muted">{{ t('mediaItem.noOverview') }}</p>

              <p v-if="quality.length > 0" class="mt-4 text-xs text-flixer-muted">{{ quality.join(' · ') }}</p>

              <div v-if="payments.active.value && (paymentLock?.locked || (rentalMs !== null && rentalMs > 0))"
                class="mt-4 flex flex-wrap items-center gap-3 text-sm">
                <span v-if="paymentLock?.locked"
                  class="inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/50 px-3 py-1.5 font-semibold text-white">
                  <Icon icon="lucide:lock" class="size-4" aria-hidden="true" />{{ t('payments.lock.badge') }}
                </span>
                <span v-else
                  class="inline-flex items-center gap-2 rounded-full border border-flixer-accent/30 bg-flixer-primary/20 px-3 py-1.5 font-semibold text-white"
                  role="status">
                  <Icon icon="lucide:clock" class="size-4" aria-hidden="true" />{{ t('payments.lock.rentalLeft', {
                    time:
                      countdown(rentalMs ?? 0) }) }}
                </span>

              </div>

              <div class="mt-6 flex flex-wrap items-center gap-2">
                <Button v-if="paywalled" type="button"
                  class="inline-flex h-11 items-center gap-2 rounded border-0 bg-white px-4 text-sm font-bold text-flixer-background transition motion-reduce:transition-none hover:bg-white/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  @click="openOffers(item.id, item.title)">
                  <Icon icon="lucide:shopping-cart" class="size-5" aria-hidden="true" />
                  {{ unlockLabel }}
                </Button>
                <Button v-else-if="isBook" type="button"
                  class="inline-flex h-11 items-center gap-2 rounded border-0 bg-white px-4 text-sm font-bold text-flixer-background transition motion-reduce:transition-none hover:bg-white/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  @click="openBookReader()">
                  <Icon icon="lucide:book-open" class="size-5" aria-hidden="true" />
                  {{ t('books.read') }}
                </Button>
                <Button v-if="!paywalled && hasCompanionAudiobook" type="button"
                  class="inline-flex h-11 items-center gap-2 rounded border border-white/25 bg-white/15 px-4 text-sm font-bold text-white transition motion-reduce:transition-none hover:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  @click="playAlbum()">
                  <Icon icon="lucide:headphones" class="size-5" aria-hidden="true" />
                  {{ t('books.listen') }}
                </Button>
                <Button v-else-if="isSingleAudiobook" type="button"
                  class="inline-flex h-11 items-center gap-2 rounded border-0 bg-white px-4 text-sm font-bold text-flixer-background transition motion-reduce:transition-none hover:bg-white/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  @click="playAlbum()">
                  <Icon icon="lucide:headphones" class="size-5" aria-hidden="true" />
                  {{ t('books.listen') }}
                </Button>
                <Button v-else-if="isAlbum && item.children.length > 0" type="button"
                  class="inline-flex h-11 items-center gap-2 rounded border-0 bg-white px-4 text-sm font-bold text-flixer-background transition motion-reduce:transition-none hover:bg-white/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  @click="playAlbum()">
                  <Icon icon="lucide:play" class="size-5" aria-hidden="true" />
                  {{ item.type === 'audiobook' ? t('books.listen') : t('music.playAlbum') }}
                </Button>
                <Button v-else-if="isTrack" type="button"
                  class="inline-flex h-11 items-center gap-2 rounded border-0 bg-white px-4 text-sm font-bold text-flixer-background transition motion-reduce:transition-none hover:bg-white/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  @click="playTrackPage()">
                  <Icon icon="lucide:play" class="size-5" aria-hidden="true" />
                  {{ t('mediaItem.play') }}
                </Button>
                <Button v-if="playTarget && !paywalled" type="button"
                  class="inline-flex h-11 items-center gap-2 rounded border-0 bg-white px-4 text-sm font-bold text-flixer-background transition motion-reduce:transition-none hover:bg-white/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  @click="play(playTarget)">
                  <Icon icon="lucide:play" class="size-5" aria-hidden="true" />
                  {{ t('mediaItem.play') }}
                </Button>
                <select
                  v-if="availableSources.length > 1"
                  v-model.number="selectedSourceIndex"
                  aria-label="Playback source"
                  class="h-11 rounded border border-white/20 bg-black/50 px-3 text-sm font-medium text-white focus:border-flixer-accent focus:outline-none"
                >
                  <option v-for="(src, idx) in availableSources" :key="`${src.kind}-${src.itemId}`" :value="idx">
                    {{ src.kind === 'local' ? 'This Server' : `Buddy: ${src.label}` }}
                  </option>
                </select>
                <span
                  v-else-if="availableSources.length === 1 && availableSources[0]?.kind === 'buddy'"
                  class="inline-flex h-11 items-center gap-1.5 rounded border border-flixer-accent/40 bg-flixer-primary/20 px-3 text-xs font-semibold text-flixer-accent"
                >
                  <Icon icon="lucide:handshake" class="size-4" aria-hidden="true" />
                  Buddy: {{ availableSources[0].label }}
                </span>
                <Button v-if="!isTvMode && remoteCastItem && !paywalled" type="button"
                  class="inline-flex h-11 items-center gap-2 rounded border border-white/20 bg-white/5 px-3 text-sm font-semibold text-white transition motion-reduce:transition-none hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  @click="castItem">
                  <Icon icon="lucide:cast" class="size-5" aria-hidden="true" />
                  {{ t('remotePlayback.cast') }}
                </Button>
                <Button v-if="canUseDj && item.type === 'album'" type="button"
                  class="inline-flex h-11 items-center gap-2 rounded border border-purple-400/40 bg-purple-600/25 px-3 text-sm font-semibold text-purple-100 transition motion-reduce:transition-none hover:bg-purple-600/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  @click="openFlixerDj(`album:${item.id}`)">
                  <Icon icon="lucide:disc-3" class="size-5" aria-hidden="true" />
                  Flixer DJ
                </Button>
                <Button v-if="item.type === 'movie' || item.type === 'series'" type="button"
                  class="inline-flex h-11 items-center gap-2 rounded border border-white/20 bg-white/5 px-3 text-sm font-semibold text-white transition motion-reduce:transition-none hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:cursor-wait disabled:opacity-60"
                  :disabled="trailerLoading" @click="playTrailer">
                  <Icon icon="lucide:clapperboard" class="size-5" aria-hidden="true" />
                  {{ t('mediaItem.trailer') }}
                </Button>
                <Button v-if="canWatchLater" type="button"
                  class="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded border border-white/20 bg-white/5 px-3 text-sm font-semibold text-white/80 transition hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-60"
                  :aria-label="t(savedForLater ? 'userMedia.saved' : 'userMedia.save')"
                  :title="t(savedForLater ? 'userMedia.saved' : 'userMedia.save')" :aria-pressed="savedForLater"
                  :disabled="savingForLater" @click="toggleWatchLater">
                  <Icon :icon="savedForLater ? 'lucide:bookmark-check' : 'lucide:bookmark'" class="size-5"
                    aria-hidden="true" />
                  {{ t(savedForLater ? 'userMedia.saved' : 'userMedia.save') }}
                </Button>
                <div v-if="hasMoreActions" ref="actionMenuRoot" class="relative">
                  <Button ref="actionMenuButton" type="button"
                    class="grid size-11 place-items-center rounded border border-white/20 bg-white/5 p-0 text-white/75 transition hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                    :aria-label="t('home.nav.more')" :title="t('home.nav.more')"
                    :aria-expanded="actionMenuOpen" aria-controls="media-item-more-actions"
                    @click="toggleActionMenu">
                    <Icon icon="lucide:chevron-down" class="size-5 transition-transform"
                      :class="{ 'rotate-180': actionMenuOpen }" aria-hidden="true" />
                  </Button>
                </div>
                <div v-if="canFavorite || canDownloadItem || (!isTvMode && playTarget)" class="ml-auto flex shrink-0 items-center gap-1">
                  <Button v-if="canDownloadItem" type="button"
                    class="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded border-0 bg-transparent px-2 text-xs font-semibold transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                    :class="isItemDownloaded || isDownloadingItem ? 'text-flixer-accent' : 'text-white/70 hover:text-white'"
                    :aria-label="formatDownloadLabel()" :title="formatDownloadLabel()"
                    @click="downloadCurrent">
                    <span v-if="isDownloadingItem" class="size-4 animate-spin rounded-full border-2 border-flixer-accent/30 border-t-flixer-accent" aria-hidden="true"></span>
                    <Icon v-else :icon="isItemDownloaded ? 'lucide:check-circle-2' : 'lucide:download'" class="size-5" aria-hidden="true" />
                    <span v-if="isDownloadingItem">{{ formatDownloadLabel() }}</span>
                  </Button>
                  <FavoriteToggle v-if="canFavorite" :item-id="item.id" compact
                    class="!bg-transparent hover:!bg-white/10" />
                  <Button v-if="!isTvMode && playTarget && !paywalled" type="button"
                    class="grid size-10 shrink-0 place-items-center rounded border-0 bg-transparent p-0 text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                    :aria-label="t('userMedia.addQueue')" :title="t('userMedia.addQueue')" @click="void queueVideo()">
                    <Icon icon="lucide:list-plus" class="size-5" aria-hidden="true" />
                  </Button>
                  <Button v-if="!isTvMode && playTarget" type="button"
                    class="grid size-10 shrink-0 place-items-center rounded border-0 bg-transparent p-0 text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                    :aria-label="t('userMedia.addCollection')" :title="t('userMedia.addCollection')"
                    @click="addToVideoCollection">
                    <Icon icon="lucide:library" class="size-5" aria-hidden="true" />
                  </Button>
                </div>
                <Teleport to="body">
                  <div v-if="actionMenuOpen && hasMoreActions" id="media-item-more-actions" ref="actionMenuPanel"
                    class="fixed z-[60] max-h-[calc(100vh-1rem)] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded border border-white/10 bg-flixer-surface/95 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl"
                    :style="actionMenuPosition">
                    <Button v-if="!isTvMode && canReportIssue" type="button" :class="actionMenuItemClass"
                      @click="closeActionMenu(); reportIssue()">
                      <Icon icon="lucide:flag" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
                      {{ t('issues.reportIssue') }}
                    </Button>
                    <Button v-if="partyItemId && (!isTvMode || isTrack)" type="button"
                      :class="actionMenuItemClass" :disabled="partyBusy"
                      @click="closeActionMenu(); startParty()">
                      <Icon icon="lucide:users-round" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
                      {{ t(isTrack ? 'party.startListen' : 'party.startWatch') }}
                    </Button>
                    <Button v-if="isMusic" type="button" :class="actionMenuItemClass"
                      @click="closeActionMenu(); addToPlaylist(item.id, item.title, isAlbum)">
                      <Icon icon="lucide:list-music" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
                      {{ t('social.addToPlaylist') }}
                    </Button>
                    <Button v-if="!isTvMode && canMarkWatched" type="button" :class="actionMenuItemClass"
                      :aria-pressed="itemWatched"
                      @click="closeActionMenu(); toggleWatched(item.id, !itemWatched)">
                      <Icon icon="lucide:eye" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
                      {{ itemWatched ? t('mediaItem.markUnwatched') : t('mediaItem.markWatched') }}
                    </Button>

                    <div v-if="!isTvMode && isAdmin" :class="hasPrimaryMoreActions ? 'mt-1 border-t border-white/10 pt-1' : ''">
                      <p class="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-flixer-muted">
                        {{ t('header.administration') }}
                      </p>
                      <Button v-if="canManageSubtitles" type="button" :class="actionMenuItemClass"
                        @click="closeActionMenu(); manageSubtitles()">
                        <Icon icon="lucide:captions" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
                        {{ t('subtitles.manage') }}
                      </Button>
                      <Button v-if="isTrack" type="button" :class="actionMenuItemClass"
                        @click="closeActionMenu(); openLyricsSync({ id: item.id, title: item.title })">
                        <Icon icon="lucide:mic-vocal" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
                        {{ item.lyricsStatus === 'unsynced' ? 'Sync Lyrics' : (item.lyricsStatus === 'synced' || item.lyricsStatus === 'word_synced') ? 'Edit Lyrics Sync' : 'Add & Sync Lyrics' }}
                      </Button>
                      <Button type="button" :class="actionMenuItemClass"
                        @click="closeActionMenu(); manageMedia()">
                        <Icon icon="lucide:pencil" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
                        {{ t('admin.media.edit') }}
                      </Button>
                      <Button v-if="canManageChapters" type="button" :class="actionMenuItemClass"
                        @click="closeActionMenu(); manageChapters()">
                        <Icon icon="lucide:clapperboard" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
                        {{ t('mediaItem.manageChapters') }}
                      </Button>
                    </div>
                  </div>
                </Teleport>
              </div>
            </div>
          </div>
        </section>

        <div class="space-y-10 pt-4">
          <PluginSlotHost location="media.detail" :context="{ itemId: item.id, title: item.title, type: item.type }"
            class="page-gutter" />
          <MediaRow v-if="playTarget && chapters.length > 0 && PLAYABLE.includes(item.type)"
            :title="t('mediaItem.chapters')">
            <li v-for="(chapter, index) in visibleChapters" :key="chapter.startMs" class="shrink-0 snap-start">
              <Button type="button"
                class="group relative block aspect-video h-auto w-56 overflow-hidden rounded border border-flixer-border bg-flixer-surface p-0 text-left font-normal transition duration-300 hover:-translate-y-1 hover:border-white/30 hover:bg-flixer-surface hover:shadow-xl hover:shadow-black/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent sm:w-64"
                :style="chapterThumbStyle(chapter.startMs)"
                @click="play({ ...playTarget, startAt: chapter.startMs / 1000 })">
                <span class="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                <span class="absolute inset-x-0 bottom-0 p-3">
                  <span class="block truncate text-sm font-semibold text-white">{{ chapter.title ||
                    t('mediaItem.chapterN', { n: index + 1 }) }}</span>
                  <span class="block font-mono text-xs text-white/70">{{ chapterTime(chapter.startMs) }}</span>
                </span>
              </Button>
            </li>
            <li v-if="hasMoreChapters" key="__chapters_sentinel" :ref="setChaptersSentinel" class="w-1 shrink-0" aria-hidden="true" />
          </MediaRow>

          <section v-if="isShow && seasons.length > 0" :aria-label="t('mediaItem.seasons')" class="page-gutter">
            <h2 class="mb-3 text-xl font-semibold text-white">{{ t('mediaItem.seasons') }}</h2>
            <div class="flex flex-wrap gap-2" role="tablist">
              <Button v-for="(season, index) in seasons" :key="season.id" type="button" role="tab"
                :aria-selected="index === activeSeason" class="h-auto rounded border-0 px-4 py-2 text-sm font-semibold transition"
                :class="index === activeSeason ? 'bg-white text-flixer-background hover:bg-white' : 'bg-white/10 text-white hover:bg-white/15'"
                @click="activeSeason = index">
                {{ seasonLabel(season) }}
              </Button>
            </div>
          </section>

          <section v-if="audiobookChapters.length > 0" :aria-label="t('mediaItem.chapters')" class="page-gutter">
            <h2 class="mb-3 text-xl font-semibold text-white">{{ t('mediaItem.chapters') }}</h2>
            <ul class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <li v-for="chapter in audiobookChapters" :key="chapter.id">
                <button
                  type="button"
                  class="flex w-full items-center justify-between gap-3 rounded border border-flixer-border bg-flixer-surface/40 px-3.5 py-2.5 text-left transition motion-reduce:transition-none hover:border-white/25 hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  @click="playAlbum(chapter.id)"
                >
                  <span class="min-w-0 truncate text-sm font-medium text-white">{{ chapter.title }}</span>
                  <span class="flex shrink-0 items-center gap-2 text-xs text-flixer-muted">
                    <span v-if="chapter.runtimeMinutes">{{ runtime(chapter.runtimeMinutes) }}</span>
                    <Icon icon="lucide:play" class="size-3.5 text-white/70" aria-hidden="true" />
                  </span>
                </button>
              </li>
            </ul>
          </section>

          <section v-if="!isBook && item.type !== 'audiobook' && episodes.length > 0" :aria-label="listTitle" class="page-gutter">
            <h2 v-if="!isShow" class="mb-3 text-xl font-semibold text-white">{{ listTitle }}</h2>
            <ul
              class="divide-y divide-flixer-border overflow-hidden rounded border border-flixer-border bg-flixer-surface/40">
              <li v-for="episode in visibleEpisodes" :key="episode.id"
                class="flex items-center transition motion-reduce:transition-none hover:bg-white/5">
                <RouterLink :to="{ name: 'media-item', params: { id: episode.id } }"
                  class="flex min-w-0 flex-1 items-center gap-4 p-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent">
                  <div v-if="episode.type !== 'track'"
                    class="aspect-video w-32 shrink-0 overflow-hidden rounded bg-flixer-surface sm:w-44">
                    <AuthImage v-if="episode.thumb !== null" scope="library" :item-id="episode.id"
                      :index="episode.thumb" :version="episode.updatedAt" :width="320" alt="" />
                    <EpisodeTrickplayThumb v-else-if="PLAYABLE.includes(episode.type)" :item-id="episode.id" />
                  </div>
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-semibold text-white">{{ episodeLabel(episode) }}</p>
                    <p v-if="episode.runtimeMinutes || (episode.type === 'track' && item.type !== 'audiobook')" class="flex flex-wrap items-center gap-2 text-xs text-flixer-muted">
                      <span v-if="episode.runtimeMinutes">{{ runtime(episode.runtimeMinutes) }}</span>
                      <span v-if="episode.type === 'track' && item.type !== 'audiobook' && episode.lyricsStatus === 'word_synced'"
                        class="inline-flex items-center rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                        Word-by-word synced
                      </span>
                      <span v-else-if="episode.type === 'track' && item.type !== 'audiobook' && episode.lyricsStatus === 'synced'"
                        class="inline-flex items-center rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Synced lyrics
                      </span>
                      <span v-else-if="episode.type === 'track' && item.type !== 'audiobook' && episode.lyricsStatus === 'unsynced'"
                        class="inline-flex items-center rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        Unsynced lyrics
                      </span>
                      <span v-else-if="episode.type === 'track' && item.type !== 'audiobook' && isAdmin"
                        class="inline-flex items-center rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-flixer-muted">
                        No lyrics
                      </span>
                    </p>
                    <p v-if="episode.overview" class="mt-1 line-clamp-2 text-xs text-flixer-text/80">{{ episode.overview
                      }}</p>
                  </div>
                </RouterLink>
                <Button v-if="episode.type === 'track' && item.type !== 'audiobook' && isAdmin" type="button"
                  class="mr-1 grid size-10 shrink-0 place-items-center rounded border-0 p-0 transition motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  :class="episode.lyricsStatus === 'unsynced'
                    ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                    : 'bg-white/10 text-white hover:bg-white/20'"
                  :aria-label="episode.lyricsStatus === 'unsynced' ? `Sync lyrics for ${episode.title}` : (episode.lyricsStatus === 'synced' || episode.lyricsStatus === 'word_synced') ? `Edit lyrics sync for ${episode.title}` : `Add & sync lyrics for ${episode.title}`"
                  :title="episode.lyricsStatus === 'unsynced' ? 'Sync Lyrics' : (episode.lyricsStatus === 'synced' || episode.lyricsStatus === 'word_synced') ? 'Edit Lyrics Sync' : 'Add & Sync Lyrics'"
                  @click="openLyricsSync({ id: episode.id, title: episode.title })">
                  <Icon icon="lucide:mic-vocal" class="size-5" aria-hidden="true" />
                </Button>
                <Button v-if="!isTvMode && WATCHABLE.includes(episode.type)" type="button"
                  class="mr-2 grid size-10 shrink-0 place-items-center rounded border-0 bg-transparent p-0 transition motion-reduce:transition-none hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  :class="episode.watched ? 'text-flixer-accent' : 'text-white/50'" :aria-pressed="episode.watched"
                  :aria-label="episode.watched ? t('mediaItem.markUnwatched') : t('mediaItem.markWatched')"
                  :title="episode.watched ? t('mediaItem.markUnwatched') : t('mediaItem.markWatched')"
                  @click="toggleWatched(episode.id, !episode.watched)">
                  <Icon icon="lucide:check" class="size-5" aria-hidden="true" />
                </Button>
                <FavoriteToggle v-if="episode.type === 'track'" :item-id="episode.id" :compact="true" class="mr-1" />
                <Button v-if="episode.type === 'track'" type="button"
                  class="mr-1 grid size-10 shrink-0 place-items-center rounded border-0 bg-white/10 p-0 text-white transition motion-reduce:transition-none hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  :aria-label="t('social.addToPlaylistFor', { title: episode.title })"
                  :title="t('social.addToPlaylist')" @click="addToPlaylist(episode.id, episode.title)">
                  <Icon icon="lucide:plus" class="size-5" aria-hidden="true" />
                </Button>
                <Button v-if="episode.type === 'track'" type="button"
                  class="mr-3 grid size-10 shrink-0 place-items-center rounded border-0 bg-white/10 p-0 text-white transition motion-reduce:transition-none hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  :aria-label="t('music.playTrack', { title: episode.title })" @click="playAlbum(episode.id)">
                  <Icon icon="lucide:play" class="size-5" aria-hidden="true" />
                </Button>
                <Button v-else-if="PLAYABLE.includes(episode.type)" type="button"
                  class="mr-3 grid size-10 shrink-0 place-items-center rounded border-0 bg-white/10 p-0 text-white transition motion-reduce:transition-none hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                  :aria-label="`${t('mediaItem.play')} ${episode.title}`"
                  @click="play({ id: episode.id, title: playerTitle(episode, episode.seasonNumber ?? item.seasonNumber ?? seasons[activeSeason]?.seasonNumber ?? null) })">
                  <Icon icon="lucide:play" class="size-5" aria-hidden="true" />
                </Button>
              </li>
            </ul>
            <InfiniteScrollSentinel :has-more="hasMoreEpisodes" :set-sentinel="setEpisodesSentinel" />
          </section>

          <section v-if="item.cast.length > 0" :aria-label="t('mediaItem.cast')" class="page-gutter">
            <h2 class="mb-3 text-xl font-semibold text-white">{{ t('mediaItem.cast') }}</h2>
            <ul data-tv-row data-tv-grid data-tv-scroll="nearest"
              class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              <li v-for="person in item.cast" :key="`${person.name}-${person.role}`"
                class="flex items-center gap-3 rounded border border-flixer-border bg-flixer-surface/40 px-3 py-2">
                <PersonAvatar :person-id="person.id" :name="person.name" :has-image="person.hasImage" :width="40"
                  class="size-10 shrink-0 rounded" />
                <div class="min-w-0">
                  <RouterLink :to="{ name: 'person', params: { id: person.id } }"
                    class="block truncate text-sm font-medium text-white hover:underline">{{ person.name }}</RouterLink>
                  <p v-if="person.role" class="truncate text-xs text-flixer-muted">{{ person.role }}</p>
                </div>
              </li>
            </ul>
          </section>

          <section v-if="item.crew.length > 0" :aria-label="t('mediaItem.crew')" class="page-gutter">
            <h2 class="mb-3 text-xl font-semibold text-white">{{ t('mediaItem.crew') }}</h2>
            <ul data-tv-row data-tv-grid data-tv-scroll="nearest"
              class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              <li v-for="person in item.crew" :key="`${person.name}-${person.role}`"
                class="flex items-center gap-3 rounded border border-flixer-border bg-flixer-surface/40 px-3 py-2">
                <PersonAvatar :person-id="person.id" :name="person.name" :has-image="person.hasImage" :width="40"
                  class="size-10 shrink-0 rounded" />
                <div class="min-w-0">
                  <RouterLink :to="{ name: 'person', params: { id: person.id } }"
                    class="block truncate text-sm font-medium text-white hover:underline">{{ person.name }}</RouterLink>
                  <p class="truncate text-xs text-flixer-muted">{{ te(`person.roles.${person.role}`) ?
                    t(`person.roles.${person.role}`) : person.role }}</p>
                </div>
              </li>
            </ul>
          </section>

          <section v-if="item.studios.length > 0" class="page-gutter">
            <h2 class="mb-1 text-sm font-semibold uppercase tracking-wide text-flixer-muted">{{ t('mediaItem.studios')
              }}</h2>
            <p class="text-sm text-flixer-text/90">{{ item.studios.join(', ') }}</p>
          </section>
        </div>
      </template>

    </main>

    <MobileTabBar :tabs="mobileTabs" />
  </div>
</template>

<style scoped>
html.flixer-tv .tv-media-item-hero {
  margin-left: calc(-1 * var(--tv-rail-size, 0px));
  transition: margin-left 300ms cubic-bezier(0.4, 0, 0.2, 1);
}

html.flixer-tv .tv-media-item-hero > .media-item-hero {
  padding-left: calc(var(--tv-rail-size, 0px) + max(1.5rem, calc((100% - var(--content-max, 110rem)) / 2)));
  transition: padding-left 300ms cubic-bezier(0.4, 0, 0.2, 1);
}

html.capacitor .media-item-hero,
html.capacitor .media-item-state {
  padding-top: max(10rem, calc(max(env(safe-area-inset-top, 0px), 3.5rem) + 6.5rem));
}

.poster-fade-enter-active,
.poster-fade-leave-active {
  transition: opacity 180ms ease;
}

.poster-fade-enter-from,
.poster-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {

  html.flixer-tv .tv-media-item-hero,
  html.flixer-tv .tv-media-item-hero > .media-item-hero,
  .poster-fade-enter-active,
  .poster-fade-leave-active {
    transition: none;
  }
}

@media (min-width: 40rem) {

  html.capacitor .media-item-hero,
  html.capacitor .media-item-state {
    padding-top: 11rem;
  }
}
</style>
