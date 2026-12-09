<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { Icon } from '@iconify/vue'
import { Button } from '@ui-sdk/vue/button'
import axios from 'axios'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { getPerson, getPersonTracks, refreshPersonProfile, type PersonCredits, type PersonTrack } from '../api'
import PersonEditModal from '../components/admin/PersonEditModal.vue'
import MediaCard from '../components/home/MediaCard.vue'
import MobileTabBar from '../components/home/MobileTabBar.vue'
import RemotePlaybackModal from '../components/player/RemotePlaybackModal.vue'
import AuthImage from '../components/ui/AuthImage.vue'
import CardGridSkeleton from '../components/ui/CardGridSkeleton.vue'
import ClampedText from '../components/ui/ClampedText.vue'
import FavoriteToggle from '../components/ui/FavoriteToggle.vue'
import InfiniteScrollSentinel from '../components/ui/InfiniteScrollSentinel.vue'
import MusicBanner from '../components/ui/MusicBanner.vue'
import PersonAvatar from '../components/ui/PersonAvatar.vue'
import Skeleton from '../components/ui/Skeleton.vue'
import { getMobileTabs } from '../composables/homeNav'
import { notify } from '../composables/notify'
import { useAudioPlayer, type QueueTrack } from '../composables/useAudioPlayer'
import { useOfflineDownloads, type OfflineItemInput } from '../composables/useOfflineDownloads'
import { describeRequestError, useProfile } from '../composables/useProfile'
import { useWindowedList } from '../composables/useWindowedList'
import { isTvMode } from '../platform/tvMode'
import { catchError } from '../utils/catchError'

const { t, te } = useI18n()
const route = useRoute()
const router = useRouter()
const { profile: userProfile, load: loadProfile } = useProfile()
void loadProfile().catch(() => undefined)
const isAdmin = computed(() => userProfile.value?.role === 'admin')
const mobileTabs = computed(getMobileTabs)
const audioPlayer = useAudioPlayer()
const offlineDownloads = useOfflineDownloads()

const routeName = computed(() => String(route.params.id ?? ''))
const name = ref('')
const hasImage = ref(false)
const avatarVersion = ref(0)
const tracks = ref<PersonTrack[]>([])
const loadingTracks = ref(false)
const actionMenuOpen = ref(false)
const actionMenuRoot = ref<HTMLDivElement | null>(null)
const actionMenuButton = ref<{ $el?: HTMLElement } | HTMLButtonElement | null>(null)
const actionMenuPanel = ref<HTMLDivElement | null>(null)
const actionMenuPosition = ref({ top: '0px', left: '0px' })
const actionMenuItemClass = 'flex min-h-10 w-full items-center gap-3 rounded px-3 py-2 text-left text-sm text-flixer-text hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:cursor-not-allowed disabled:opacity-50'
const refreshingMetadata = ref(false)

const fallbackArt = computed(() => {
  const group = groups.value.find((entry) => entry.role === 'artist')
  const card = group?.items.find((item) => item.poster !== null || item.backdrop !== null)
  const index = card?.poster ?? card?.backdrop ?? null
  return card && index !== null ? { itemId: card.id, index, version: card.updatedAt } : null
})
const backdropArt = computed(() => {
  const card = groups.value.flatMap((group) => group.items).find((item) => item.backdrop !== null)
  return card && card.backdrop !== null ? { itemId: card.id, index: card.backdrop, version: card.updatedAt } : null
})
const isArtist = computed(() => groups.value.some((entry) => entry.role === 'artist'))
const totalTitles = computed(() => new Set(groups.value.flatMap((entry) => entry.items.map((item) => item.id))).size)
const yearRange = computed(() => {
  const years = groups.value.flatMap((entry) => entry.items.map((item) => item.year)).filter((year): year is number => typeof year === 'number')
  if (years.length === 0) return ''
  const first = Math.min(...years)
  const last = Math.max(...years)
  return first === last ? String(first) : `${first} – ${last}`
})
const kinds = computed(() => groups.value.map((entry) => (te(`person.kinds.${entry.role}`) ? t(`person.kinds.${entry.role}`) : entry.role)))
const profile = ref<PersonCredits['profile']>(null)
const groups = ref<PersonCredits['groups']>([])
const flatCredits = computed(() => groups.value.flatMap((group) => group.items.map((item) => ({ role: group.role, item }))))
const { visibleItems: visibleCredits, hasMore: hasMoreCredits, setSentinel: setCreditsSentinel } = useWindowedList(flatCredits, 24)
const visibleGroups = computed(() => {
  const byRole = new Map<string, PersonCredits['groups'][number]['items']>()
  for (const { role, item } of visibleCredits.value) {
    let list = byRole.get(role)
    if (!list) {
      list = []
      byRole.set(role, list)
    }
    list.push(item)
  }
  return groups.value
    .filter((group) => byRole.has(group.role))
    .map((group) => ({ role: group.role, totalCount: group.items.length, items: byRole.get(group.role)! }))
})
const externalCreditsNotInLibrary = computed(() => {
  const external = profile.value?.externalCredits ?? []
  if (!external.length) return []
  const localTitles = new Set(
    groups.value.flatMap((g) => g.items.map((item) => item.title.trim().toLowerCase()))
  )
  return external.filter((entry) => !localTitles.has(entry.title.trim().toLowerCase()))
})
const isLoading = ref(true)
const failed = ref(false)
const notFound = ref(false)

const isDownloadingArtist = computed(() => {
  if (tracks.value.length === 0) return false
  return tracks.value.some((tr) => offlineDownloads.taskFor(tr.id) !== null)
})
const isArtistDownloaded = computed(() => {
  if (tracks.value.length === 0) return false
  return tracks.value.every((tr) => offlineDownloads.isDownloaded(tr.id))
})
const hasMoreActions = computed(() => tracks.value.length > 0 || (!isTvMode && isAdmin.value))

function toQueueTrack(tr: PersonTrack): QueueTrack {
  return {
    id: tr.id,
    title: tr.title,
    artist: tr.artist ?? name.value,
    artistId: routeName.value,
    album: tr.albumTitle ?? null,
    albumId: tr.albumId ?? null,
    art: tr.poster !== null ? { itemId: tr.albumId ?? tr.id, index: tr.poster, version: tr.updatedAt } : fallbackArt.value,
  }
}

function shuffledQueue(): QueueTrack[] {
  const list = tracks.value.map(toQueueTrack)
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

function playArtistShuffle() {
  const queue = shuffledQueue()
  if (queue.length === 0) return
  audioPlayer.playQueue(queue, 0)
}

function castArtist() {
  const queue = shuffledQueue()
  if (queue.length === 0) return
  void openModal<void>(RemotePlaybackModal, {
    props: { cast: { kind: 'audio', tracks: queue.slice(0, 200), startIndex: 0 } },
  }).catch(() => undefined)
}

function downloadArtist() {
  if (tracks.value.length === 0) return
  if (isDownloadingArtist.value) {
    void router.push({ name: 'downloads' })
    return
  }
  const batch: OfflineItemInput[] = tracks.value.map((tr) => ({
    id: tr.id,
    type: 'track',
    title: tr.title,
    subtitle: tr.artist ?? name.value,
    albumId: tr.albumId ?? undefined,
    albumTitle: tr.albumTitle ?? undefined,
    year: tr.year ?? undefined,
    art: tr.poster !== null ? { itemId: tr.albumId ?? tr.id, index: tr.poster, version: tr.updatedAt } : fallbackArt.value,
  }))
  offlineDownloads.enqueueBatch(batch, 'audio')
}

function queueArtistTracks() {
  const queue = tracks.value.map(toQueueTrack)
  if (queue.length === 0) return
  const activeIdx = audioPlayer.queue.value.length > 0 ? Math.max(0, audioPlayer.position.value) : 0
  audioPlayer.playQueue([...audioPlayer.queue.value, ...queue], activeIdx)
  notify.success(`Added ${queue.length} tracks to queue.`)
}

function getActionMenuTriggerEl(): HTMLElement | null {
  if (!actionMenuButton.value) return null
  return actionMenuButton.value instanceof HTMLElement ? actionMenuButton.value : (actionMenuButton.value.$el ?? null)
}

function closeActionMenu() {
  actionMenuOpen.value = false
}

async function toggleActionMenu() {
  actionMenuOpen.value = !actionMenuOpen.value
  if (!actionMenuOpen.value) return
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
  const top = below + panelRect.height <= window.innerHeight - gutter ? below : Math.max(gutter, triggerRect.top - panelRect.height - gutter)
  actionMenuPosition.value = { top: `${Math.round(top)}px`, left: `${Math.round(left)}px` }
}

function onDocumentClick(event: MouseEvent) {
  if (!actionMenuOpen.value) return
  const target = event.target as Node | null
  if (target && (actionMenuRoot.value?.contains(target) || actionMenuPanel.value?.contains(target))) return
  closeActionMenu()
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', onDocumentClick)
}

let controller: AbortController | undefined

async function load() {
  controller?.abort()
  controller = new AbortController()
  isLoading.value = true
  failed.value = false
  notFound.value = false
  groups.value = []
  tracks.value = []
  hasImage.value = false
  profile.value = null
  const [error, person] = await catchError(getPerson(routeName.value, controller.signal))
  if (error) {
    if ((error as { code?: string }).code === 'ERR_CANCELED') return
    if (axios.isAxiosError(error) && error.response?.status === 404) notFound.value = true
    else failed.value = true
  } else {
    name.value = person.name
    hasImage.value = person.hasImage
    avatarVersion.value += 1
    profile.value = person.profile
    groups.value = person.groups
    if (person.groups.some((g) => g.role === 'artist')) {
      loadingTracks.value = true
      const [tracksErr, loadedTracks] = await catchError(getPersonTracks(routeName.value, controller.signal))
      loadingTracks.value = false
      if (!tracksErr && Array.isArray(loadedTracks)) {
        tracks.value = loadedTracks
      }
    }
  }
  isLoading.value = false
}

watch(routeName, () => void load(), { immediate: true })
onBeforeUnmount(() => {
  controller?.abort()
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', onDocumentClick)
  }
})

async function openEdit() {
  const saved = await openModal<boolean>(PersonEditModal, {
    group: 'default',
    props: { personId: routeName.value, name: name.value, hasImage: hasImage.value, profile: profile.value },
  }).catch(() => false)
  if (saved) {
    await load()
  }
}

async function refreshMetadata() {
  refreshingMetadata.value = true
  try {
    const [error] = await catchError(refreshPersonProfile(routeName.value))
    if (error) {
      notify.error(describeRequestError(error, 'Could not refresh person metadata.'))
      return
    }
    notify.success(`Refreshed ${name.value}.`)
    await load()
  } finally {
    refreshingMetadata.value = false
  }
}
</script>

<template>
  <div class="min-h-screen bg-flixer-background pb-24 font-sans text-flixer-text md:pb-12"
    :class="{ 'overflow-x-hidden': !isTvMode }">
    <main>
      <div v-if="isLoading" class="page-gutter pt-28 sm:pt-32" role="status" :aria-label="t('common.loading')">
        <div class="flex items-end gap-6">
          <Skeleton class="aspect-square w-32 shrink-0 rounded sm:w-52" />
          <div class="w-full max-w-md space-y-4 pb-2">
            <Skeleton class="h-4 w-24" />
            <Skeleton class="h-10 w-3/4" />
            <Skeleton class="h-4 w-1/2" />
          </div>
        </div>
        <div class="mt-12">
          <Skeleton class="mb-5 h-5 w-24" />
          <CardGridSkeleton :count="6" />
        </div>
      </div>
      <div v-else-if="failed || notFound" class="page-gutter pt-32" aria-live="polite">
        <p :class="failed ? 'text-red-400' : 'text-flixer-muted'" class="text-sm" :role="failed ? 'alert' : undefined">
          {{ failed ? t('person.error') : t('person.notFound') }}</p>
      </div>

      <template v-else>
        <header class="relative overflow-hidden" :class="{ 'tv-person-hero': isTvMode }">
          <div v-if="backdropArt" class="absolute inset-0">
            <AuthImage scope="library" :item-id="backdropArt.itemId" :index="backdropArt.index"
              :version="backdropArt.version" :width="1600" alt="" img-class="size-full object-cover object-top" />
          </div>
          <MusicBanner v-else-if="isArtist" :seed="routeName" />
          <div class="absolute inset-0 bg-gradient-to-t from-flixer-background"
            :class="isArtist && !backdropArt ? 'via-flixer-background/10 to-transparent' : 'via-flixer-background/70 to-flixer-background/30'">
          </div>
          <div v-if="backdropArt"
            class="absolute inset-0 bg-gradient-to-r from-flixer-background/90 via-flixer-background/40 to-transparent">
          </div>
          <div
            class="person-hero relative page-gutter flex flex-col gap-8 pb-10 pt-32 sm:flex-row sm:items-end sm:pt-44">
            <PersonAvatar :key="avatarVersion" :person-id="routeName" :name="name" :has-image="hasImage" :width="320" :fallback="fallbackArt"
              class="shrink-0 rounded border border-flixer-border bg-flixer-surface shadow-2xl shadow-black/60"
              :class="isArtist ? 'aspect-square w-40 sm:w-56' : 'aspect-[2/3] w-40 sm:w-56'" />
            <div class="min-w-0 max-w-3xl">
              <h1 class="mt-1 break-words text-4xl font-bold text-white drop-shadow-lg sm:text-5xl">{{ name }}</h1>
              <ClampedText
                v-if="profile?.description?.trim() && !(profile?.biography?.trim() && profile.biography.trim().startsWith(profile.description.trim()))"
                class="mt-2 italic"
                :text="profile.description"
                :title="name"
                clip
              />
              <div class="mt-4 flex flex-wrap items-center gap-3 text-sm">
                <span v-for="kind in kinds" :key="kind" class="font-medium text-white">{{ kind }}</span>
                <span class="text-flixer-muted">{{ t('person.titleCount', { count: totalTitles }, totalTitles) }}</span>
                <span v-if="yearRange" class="text-flixer-muted">{{ t('person.active', { range: yearRange }) }}</span>
              </div>
              <div v-if="profile?.biography?.trim()" class="mt-4">
                <ClampedText :text="profile.biography" :title="name" clip />
                <p v-if="profile.source" class="mt-3 text-xs text-flixer-muted">
                  <a v-if="profile.sourceUrl" :href="profile.sourceUrl" target="_blank" rel="noopener noreferrer"
                    class="hover:text-white hover:underline">{{ t('person.source', { source: profile.source }) }}</a>
                  <template v-else>{{ t('person.source', { source: profile.source }) }}</template>
                </p>
              </div>
              <p v-else-if="!profile?.description?.trim()" class="mt-4 text-sm text-flixer-muted">
                No description available yet.
              </p>

              <div class="mt-6 flex flex-wrap items-center gap-2">
                <Button v-if="isArtist" type="button"
                  class="inline-flex h-11 items-center gap-2 rounded border-0 bg-white px-4 text-sm font-bold text-flixer-background transition motion-reduce:transition-none hover:bg-white/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-50"
                  :disabled="loadingTracks || tracks.length === 0"
                  @click="playArtistShuffle">
                  <Icon icon="lucide:shuffle" class="size-5" aria-hidden="true" />
                  Play Artist
                </Button>
                <Button v-if="!isTvMode && isArtist" type="button"
                  class="inline-flex h-11 items-center gap-2 rounded border border-white/20 bg-white/5 px-3 text-sm font-semibold text-white transition motion-reduce:transition-none hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-50"
                  :disabled="loadingTracks || tracks.length === 0"
                  @click="castArtist">
                  <Icon icon="lucide:cast" class="size-5" aria-hidden="true" />
                  Cast
                </Button>
                <div v-if="hasMoreActions" ref="actionMenuRoot" class="relative">
                  <Button ref="actionMenuButton" type="button"
                    class="grid size-11 place-items-center rounded border border-white/20 bg-white/5 p-0 text-white/75 transition hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                    :aria-label="t('home.nav.more')" :title="t('home.nav.more')"
                    :aria-expanded="actionMenuOpen" aria-controls="person-more-actions"
                    @click="toggleActionMenu">
                    <Icon icon="lucide:chevron-down" class="size-5 transition-transform"
                      :class="{ 'rotate-180': actionMenuOpen }" aria-hidden="true" />
                  </Button>
                </div>
                <div class="ml-auto flex shrink-0 items-center gap-1">
                  <Button v-if="isArtist && tracks.length > 0" type="button"
                    class="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded border-0 bg-transparent px-2 text-xs font-semibold transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                    :class="isArtistDownloaded || isDownloadingArtist ? 'text-flixer-accent' : 'text-white/70 hover:text-white'"
                    :aria-label="isDownloadingArtist ? t('downloads.downloading') : isArtistDownloaded ? t('downloads.downloaded') : t('downloads.download')"
                    :title="isDownloadingArtist ? t('downloads.downloading') : isArtistDownloaded ? t('downloads.downloaded') : t('downloads.download')"
                    @click="downloadArtist">
                    <span v-if="isDownloadingArtist" class="size-4 animate-spin rounded-full border-2 border-flixer-accent/30 border-t-flixer-accent" aria-hidden="true"></span>
                    <Icon v-else :icon="isArtistDownloaded ? 'lucide:check-circle-2' : 'lucide:download'" class="size-5" aria-hidden="true" />
                  </Button>
                  <FavoriteToggle :item-id="routeName" kind="person" compact class="!bg-transparent hover:!bg-white/10" />
                </div>
                <Teleport to="body">
                  <div v-if="actionMenuOpen && hasMoreActions" id="person-more-actions" ref="actionMenuPanel"
                    class="fixed z-[60] max-h-[calc(100vh-1rem)] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded border border-white/10 bg-flixer-surface/95 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl"
                    :style="actionMenuPosition">
                    <Button v-if="tracks.length > 0" type="button" :class="actionMenuItemClass"
                      @click="closeActionMenu(); queueArtistTracks()">
                      <Icon icon="lucide:list-plus" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
                      {{ t('userMedia.addQueue') }}
                    </Button>
                    <div v-if="!isTvMode && isAdmin" class="mt-1 border-t border-white/10 pt-1">
                      <p class="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-flixer-muted">
                        {{ t('header.administration') }}
                      </p>
                      <Button type="button" :class="actionMenuItemClass"
                        @click="closeActionMenu(); openEdit()">
                        <Icon icon="lucide:pencil" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
                        {{ t('admin.media.edit') }}
                      </Button>
                      <Button type="button" :class="actionMenuItemClass" :disabled="refreshingMetadata"
                        @click="closeActionMenu(); refreshMetadata()">
                        <Icon icon="lucide:refresh-cw" class="size-4 shrink-0 text-flixer-muted" :class="{ 'animate-spin': refreshingMetadata }" aria-hidden="true" />
                        {{ refreshingMetadata ? 'Refreshing…' : 'Refresh Metadata' }}
                      </Button>
                    </div>
                  </div>
                </Teleport>
              </div>
            </div>
          </div>
        </header>

        <div class="page-gutter space-y-10 pt-4">
          <section v-for="group in visibleGroups" :key="group.role">
            <div class="mb-5 flex items-baseline gap-3">
              <h2 class="text-xl font-semibold text-white sm:text-2xl">{{ te(`person.roles.${group.role}`) ?
                t(`person.roles.${group.role}`) : group.role }}</h2>
              <span class="text-sm tabular-nums text-flixer-muted">{{ group.totalCount }}</span>
            </div>
            <ul data-tv-row data-tv-grid data-tv-scroll="nearest"
              class="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
              <MediaCard v-for="entry in group.items" :key="entry.id" class="!w-auto"
                :variant="group.role === 'artist' ? 'square' : 'poster'" :title="entry.title"
                :subtitle="[entry.detail, entry.year].filter(Boolean).join(' · ') || undefined" :item-id="entry.id"
                :image-index="entry.poster ?? entry.backdrop" :version="entry.updatedAt" />
            </ul>
          </section>
          <InfiniteScrollSentinel :has-more="hasMoreCredits" :set-sentinel="setCreditsSentinel" />
          <section v-if="externalCreditsNotInLibrary.length" class="border-t border-flixer-border/40 pt-8">
            <div class="mb-5 flex items-baseline gap-3">
              <h2 class="text-xl font-semibold text-white sm:text-2xl">More on FlixerDB</h2>
              <span class="text-sm tabular-nums text-flixer-muted">{{ externalCreditsNotInLibrary.length }}</span>
            </div>
            <ul class="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
              <li v-for="credit in externalCreditsNotInLibrary" :key="credit.id">
                <a
                  :href="credit.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="group flex flex-col rounded text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent"
                >
                  <div
                    class="relative w-full overflow-hidden rounded border border-flixer-border bg-flixer-surface transition duration-200 group-hover:border-white/30"
                    :class="credit.kind === 'album' || credit.kind === 'track' ? 'aspect-square' : 'aspect-[2/3]'"
                  >
                    <img
                      v-if="credit.imageUrl"
                      :src="credit.imageUrl"
                      :alt="credit.title"
                      loading="lazy"
                      class="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    >
                    <div v-else class="grid size-full place-items-center text-sm font-semibold text-flixer-muted">
                      {{ credit.title.slice(0, 2).toUpperCase() }}
                    </div>
                    <span class="absolute top-2 left-2 rounded border border-white/15 bg-black/70 px-1.5 py-0.5 text-[10px] font-medium uppercase text-white/85 backdrop-blur-sm">
                      {{ credit.kind }}
                    </span>
                  </div>
                  <p class="mt-2 w-full truncate text-sm font-medium text-flixer-text group-hover:text-white">{{ credit.title }}</p>
                  <p class="w-full truncate text-xs text-flixer-muted">
                    {{ [credit.character || credit.role, credit.year].filter(Boolean).join(' · ') || 'FlixerDB' }}
                  </p>
                </a>
              </li>
            </ul>
          </section>
        </div>
      </template>
    </main>

    <MobileTabBar :tabs="mobileTabs" />
  </div>
</template>

<style scoped>
html.flixer-tv .tv-person-hero {
  margin-left: calc(-1 * var(--tv-rail-size, 5rem));
  transition: margin-left 300ms cubic-bezier(0.4, 0, 0.2, 1);
}

html.flixer-tv .tv-person-hero>.person-hero {
  padding-left: calc(var(--tv-rail-size, 5rem) + max(1.5rem, calc((100% - var(--content-max, 110rem)) / 2)));
  transition: padding-left 300ms cubic-bezier(0.4, 0, 0.2, 1);
}

html.capacitor .person-hero {
  padding-top: max(10rem, calc(max(env(safe-area-inset-top, 0px), 3.5rem) + 6.5rem));
}

@media (prefers-reduced-motion: reduce) {

  html.flixer-tv .tv-person-hero,
  html.flixer-tv .tv-person-hero>.person-hero {
    transition: none;
  }
}
</style>
