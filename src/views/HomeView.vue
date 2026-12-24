<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import HeroCarousel from '../components/home/HeroCarousel.vue'
import MediaCard from '../components/home/MediaCard.vue'
import MediaRow from '../components/home/MediaRow.vue'
import HomeSkeleton from '../components/home/HomeSkeleton.vue'
import MobileTabBar from '../components/home/MobileTabBar.vue'
import RadioStationsSection from '../components/radio/RadioStationsSection.vue'
import UserMediaListModal from '../components/home/UserMediaListModal.vue'
import { openModal } from '@kolirt/vue-modal'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useAccess } from '../composables/useAccess'
import { useI18n } from 'vue-i18n'
import { getHomeContent, getHomeMusicRecommendations, getHomeRecommendations, getPreferences, setItemWatched, type HomeContent, type HomeMusicRecommendation, type HomeRecommendation, type SocialItem } from '../api'
import { getMobileTabs } from '../composables/homeNav'
import { notify } from '../composables/notify'
import { catchError } from '../utils/catchError'
import { runOptimistic } from '../utils/optimistic'
import { getDismissedRecommendations, getWatchLater, setRecommendationFeedback, setWatchLater } from '../api/userMedia'
import { useVideoQueue } from '../composables/useVideoQueue'
import { isTvMode } from '../platform/tvMode'

const { t } = useI18n()
const mobileTabs = computed(getMobileTabs)

const content = ref<HomeContent | null>(null)
const recommendations = ref<HomeRecommendation[]>([])
const recommendationsLoading = ref(false)
const musicRecommendations = ref<HomeMusicRecommendation[]>([])
const musicRecommendationsLoading = ref(false)
const recommendationsUnavailable = ref(false)
const isLoading = ref(true)
const loadFailed = ref(false)
const watchLater = ref<SocialItem[]>([])
const watchLaterLoading = ref(true)
const watchLaterFailed = ref(false)
const videoQueue = useVideoQueue()
const hasDismissedRecommendations = ref(false)
const showHomePopular = ref(true)
const showHomeRecommended = ref(true)
const showHomeRecent = ref(true)
const lowerRowsMounted = ref(typeof IntersectionObserver === 'undefined')
const lowerSentinel = ref<HTMLElement | null>(null)
let lowerObserver: IntersectionObserver | undefined

function setLowerSentinel(el: unknown) {
  lowerSentinel.value = (el as HTMLElement | null) ?? null
}

function stopLowerObserver() {
  lowerObserver?.disconnect()
  lowerObserver = undefined
}

watch(
  lowerSentinel,
  (el) => {
    stopLowerObserver()
    if (!el || lowerRowsMounted.value || typeof IntersectionObserver === 'undefined') return
    lowerObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          lowerRowsMounted.value = true
          stopLowerObserver()
        }
      },
      { rootMargin: '500px' },
    )
    lowerObserver.observe(el)
  },
  { flush: 'post' },
)

onBeforeUnmount(stopLowerObserver)

const isEmpty = computed(() => {
  const home = content.value
  return !!home && !recommendationsLoading.value && !musicRecommendationsLoading.value && home.libraries.length === 0 && home.featured.length === 0 && home.continueWatching.length === 0 && home.recentMovies.length === 0 && home.recentShows.length === 0 && home.recentAlbums.length === 0 && (home.recentBooks?.length ?? 0) === 0 && (home.popularMovies?.length ?? 0) === 0 && (home.popularShows?.length ?? 0) === 0 && (home.popularAlbums?.length ?? 0) === 0 && (home.popularBooks?.length ?? 0) === 0 && recommendations.value.length === 0 && musicRecommendations.value.length === 0 && watchLater.value.length === 0 && (isTvMode.value || videoQueue.items.value.length === 0) && !hasDismissedRecommendations.value
})

// Libraries open the section that matches their content type.
function libraryRoute(type: string) {
  if (type === 'tvshows') return '/shows'
  if (type === 'music') return '/music'
  if (type === 'books') return '/books'
  return '/movies'
}

async function markWatched(id: string) {
  await runOptimistic({
    key: `home:watched:${id}`,
    apply: () => {
      const home = content.value
      const snapshot = {
        continueWatching: home ? [...home.continueWatching] : [],
        recentMovies: home ? [...home.recentMovies] : [],
        recentShows: home ? [...home.recentShows] : [],
        popularMovies: home ? [...(home.popularMovies ?? [])] : [],
        popularShows: home ? [...(home.popularShows ?? [])] : [],
        featured: home ? [...home.featured] : [],
        recommendations: [...recommendations.value],
        musicRecommendations: [...musicRecommendations.value],
      }
      if (home) {
        home.continueWatching = home.continueWatching.filter((entry) => entry.id !== id)
        home.recentMovies = home.recentMovies.filter((entry) => entry.id !== id)
        home.recentShows = home.recentShows.filter((entry) => entry.id !== id)
        if (home.popularMovies) home.popularMovies = home.popularMovies.filter((entry) => entry.id !== id)
        if (home.popularShows) home.popularShows = home.popularShows.filter((entry) => entry.id !== id)
        home.featured = home.featured.filter((entry) => entry.id !== id)
      }
      recommendations.value = recommendations.value.filter((entry) => entry.id !== id)
      musicRecommendations.value = musicRecommendations.value.filter((entry) => entry.id !== id)
      return snapshot
    },
    commit: () => setItemWatched(id, true),
    rollback: (snapshot) => {
      const home = content.value
      if (home) {
        home.continueWatching = snapshot.continueWatching
        home.recentMovies = snapshot.recentMovies
        home.recentShows = snapshot.recentShows
        if (home.popularMovies) home.popularMovies = snapshot.popularMovies
        if (home.popularShows) home.popularShows = snapshot.popularShows
        home.featured = snapshot.featured
      }
      recommendations.value = snapshot.recommendations
      musicRecommendations.value = snapshot.musicRecommendations
    },
    onError: () => {
      notify.error(t('home.loadError'))
    },
  })
}

async function dismissRecommendation(id: string) {
  await runOptimistic({
    key: `home:dismiss:${id}`,
    apply: () => {
      const snapshot = {
        hasDismissed: hasDismissedRecommendations.value,
        recommendations: [...recommendations.value],
        musicRecommendations: [...musicRecommendations.value],
      }
      hasDismissedRecommendations.value = true
      recommendations.value = recommendations.value.filter((entry) => entry.id !== id)
      musicRecommendations.value = musicRecommendations.value.filter((entry) => entry.id !== id)
      return snapshot
    },
    commit: () => setRecommendationFeedback(id, 'dismiss'),
    rollback: (snapshot) => {
      hasDismissedRecommendations.value = snapshot.hasDismissed
      recommendations.value = snapshot.recommendations
      musicRecommendations.value = snapshot.musicRecommendations
    },
    onError: () => {
      notify.error(t('userMedia.error'))
    },
  })
}

async function reviewRecommendations() {
  await openModal<void>(UserMediaListModal, { props: { kind: 'dismissed' } }).catch(() => undefined)
  const [error, items] = await catchError(getDismissedRecommendations())
  if (!error) hasDismissedRecommendations.value = items.length > 0
  void loadRecommendations()
  void loadMusicRecommendations()
}

function reviewQueue() {
  void openModal<void>(UserMediaListModal, { props: { kind: 'queue' } }).catch(() => undefined)
}

async function removeWatchLater(id: string) {
  const [error] = await catchError(setWatchLater(id, false))
  if (error) { notify.error(t('userMedia.error')); return }
  watchLater.value = watchLater.value.filter((entry) => entry.id !== id)
}

async function loadWatchLater() {
  watchLaterLoading.value = true
  watchLaterFailed.value = false
  try {
    watchLater.value = await getWatchLater()
  } catch {
    watchLaterFailed.value = true
  } finally {
    watchLaterLoading.value = false
  }
}

async function removeQueued(id: string) {
  const [error] = await catchError(videoQueue.remove(id))
  if (error) notify.error(t('userMedia.error'))
}

let recommendationsAbort: AbortController | undefined
onBeforeUnmount(() => recommendationsAbort?.abort())
const isCanceled = (error: unknown) => (error as { code?: string }).code === 'ERR_CANCELED'

async function loadRecommendations(signal?: AbortSignal) {
  recommendationsLoading.value = true
  try {
    const [error, result] = await catchError(getHomeRecommendations(signal))
    if (error) {
      if (isCanceled(error)) return
      recommendationsUnavailable.value = true
      return
    }
    recommendations.value = result.enabled ? result.items : []
  } finally {
    recommendationsLoading.value = false
  }
}

async function loadMusicRecommendations(signal?: AbortSignal) {
  musicRecommendationsLoading.value = true
  try {
    const [error, result] = await catchError(getHomeMusicRecommendations(signal))
    if (error) {
      if (isCanceled(error)) return
      recommendationsUnavailable.value = true
      return
    }
    musicRecommendations.value = result.enabled ? result.items : []
  } finally {
    musicRecommendationsLoading.value = false
  }
}

async function load() {
  isLoading.value = true
  loadFailed.value = false
  recommendationsUnavailable.value = false
  recommendationsAbort?.abort()
  recommendations.value = []
  musicRecommendations.value = []
  recommendationsLoading.value = false
  musicRecommendationsLoading.value = false
  try {
    const [error, home] = await catchError(getHomeContent())
    if (error) {
      loadFailed.value = true
      notify.error(t('home.loadError'))
      return
    }
    content.value = home
    recommendationsAbort = new AbortController()
    void loadRecommendations(recommendationsAbort.signal)
    void loadMusicRecommendations(recommendationsAbort.signal)
  } finally {
    isLoading.value = false
  }
}

const { me: access, load: loadAccess } = useAccess()
const pausedUntil = computed(() => (access.value?.schedule.nextAllowedAt ? new Date(access.value.schedule.nextAllowedAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : null))
onMounted(() => {
  void loadAccess()
  void load()
  void loadWatchLater()
  void getPreferences().then((prefs) => {
    const p = prefs as unknown as Record<string, unknown>
    showHomePopular.value = p.showHomePopular !== false
    showHomeRecommended.value = p.showHomeRecommended !== false
    showHomeRecent.value = p.showHomeRecent !== false
    if (p.reduceMotion === true) document.documentElement.classList.add('reduce-motion')
  }).catch(() => undefined)
  void getDismissedRecommendations().then((items) => { hasDismissedRecommendations.value = items.length > 0 }).catch(() => undefined)
  void videoQueue.load().catch(() => undefined)
})
</script>

<template>
  <div class="min-h-screen bg-flixer-background pb-24 font-sans text-flixer-text md:pb-12"
    :class="{ 'overflow-x-hidden': !isTvMode }">

    <main>
      <HeroCarousel v-if="isLoading || (content && content.featured.length > 0)"
        :items="(content?.featured ?? []).map((item) => ({ ...item, blurhash: item.backdropBlurhash ?? item.posterBlurhash }))"
        :loading="isLoading" :tv="isTvMode" />
      <div v-else class="h-24 sm:h-28"></div>

      <div v-if="access && access.enforced && !access.schedule.allowed" class="page-gutter pt-4" role="status">
        <p
          class="flex items-center gap-2 rounded border border-amber-300/30 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">
          <Icon icon="lucide:moon" class="size-4 shrink-0" aria-hidden="true" />{{ pausedUntil ?
            t('access.outsideHours', { when: pausedUntil }) : t('access.outsideHoursNoTime') }}
        </p>
      </div>

      <HomeSkeleton v-if="isLoading" />

      <div v-else-if="loadFailed" class="page-gutter py-10">
        <p class="text-sm text-flixer-muted">{{ t('home.loadError') }}</p>
        <Button type="button"
          class="mt-3 h-auto rounded border-0 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/15"
          @click="void load()">{{ t('home.retry') }}</Button>
      </div>

      <div v-else-if="isEmpty" class="page-gutter py-10">
        <h2 class="text-xl font-semibold text-white">{{ t('home.emptyTitle') }}</h2>
        <p class="mt-2 max-w-xl text-sm text-flixer-muted">{{ t('home.emptyBody') }}</p>
      </div>

      <TransitionGroup v-if="!isLoading && !loadFailed && content" tag="div" name="home-row"
        class="tv-home-rows relative flex flex-col gap-8 pt-2">
        <MediaRow key="libraries" v-if="content.libraries.length > 0" :title="t('home.myMedia')">
          <MediaCard v-for="library in content.libraries" :key="library.id" variant="library" :title="library.name"
            :to="libraryRoute(library.type)" :item-id="library.cover?.itemId" :image-index="library.cover?.index"
            :version="library.cover?.updatedAt" :blurhash="library.cover?.blurhash" />
        </MediaRow>
        <RadioStationsSection key="radio-stations" />
        <MediaRow key="continue" v-if="content.continueWatching.length > 0" :title="t('home.continueWatching')">
          <MediaCard v-for="entry in content.continueWatching" :key="entry.id" variant="landscape" :title="entry.title"
            :subtitle="entry.subtitle ?? undefined" :to="{ name: 'media-item', params: { id: entry.id } }"
            :item-id="entry.imageItemId" :image-index="entry.imageIndex" :version="entry.imageUpdatedAt"
            :blurhash="entry.imageBlurhash" :progress="entry.progress" markable @watched="markWatched(entry.id)" />
        </MediaRow>
        <MediaRow key="watch-later" v-if="watchLater.length > 0 || watchLaterFailed" :title="t('userMedia.watchLater')">
          <li v-if="watchLaterLoading" class="py-3 text-sm text-flixer-muted" role="status">{{ t('common.loading') }}
          </li>
          <li v-else-if="watchLaterFailed" class="flex items-center gap-3 py-3 text-sm text-red-400" role="alert">{{
            t('userMedia.error') }}<Button type="button"
              class="h-auto rounded border-0 bg-white/10 px-3 py-1 text-sm font-normal text-flixer-text hover:bg-white/20" @click="void loadWatchLater()">{{
                t('home.retry') }}</Button></li>
          <MediaCard v-for="item in watchLater" :key="item.id" :title="item.title"
            :subtitle="item.subtitle ?? undefined" :item-id="item.imageItemId" :image-index="item.imageIndex"
            :version="item.imageUpdatedAt" :to="{ name: 'media-item', params: { id: item.id } }" dismissible
            :dismiss-label="t('userMedia.remove')" @dismiss="removeWatchLater(item.id)" />
        </MediaRow>
        <MediaRow key="up-next" v-if="!isTvMode && videoQueue.items.value.length > 0" :title="t('userMedia.queue')">
          <template #actions><Button type="button"
              class="grid size-8 place-items-center rounded border-0 bg-transparent p-0 text-flixer-muted hover:bg-white/10 hover:text-white"
              :title="t('userMedia.queue')" :aria-label="t('userMedia.queue')" @click="reviewQueue">
              <Icon icon="lucide:list-video" class="size-4" aria-hidden="true" />
            </Button></template>
          <MediaCard v-for="item in videoQueue.items.value" :key="item.id" :title="item.title"
            :subtitle="item.subtitle ?? undefined" :item-id="item.imageItemId" :image-index="item.imageIndex"
            :version="item.imageUpdatedAt" :to="{ name: 'media-item', params: { id: item.id } }" dismissible
            :dismiss-label="t('userMedia.remove')" @dismiss="removeQueued(item.id)" />
        </MediaRow>
        <MediaRow key="recommendations" v-if="showHomeRecommended && recommendations.length > 0" :title="t('home.recommendedForYou')">
          <template #actions><Button v-if="hasDismissedRecommendations" type="button"
              class="grid size-8 place-items-center rounded border-0 bg-transparent p-0 text-flixer-muted hover:bg-white/10 hover:text-white"
              :title="t('recommendationReview.title')" :aria-label="t('recommendationReview.title')"
              @click="void reviewRecommendations()">
              <Icon icon="lucide:eye-off" class="size-4" aria-hidden="true" />
            </Button></template>
          <MediaCard v-for="item in recommendations" :key="item.id" :title="item.title"
            :subtitle="item.year ? String(item.year) : undefined" :item-id="item.id" :image-index="item.poster"
            :version="item.updatedAt" :blurhash="item.posterBlurhash" dismissible @dismiss="dismissRecommendation(item.id)" />
        </MediaRow>
        <div v-if="!lowerRowsMounted" key="lower-rows-sentinel" :ref="setLowerSentinel" class="h-1 w-full" aria-hidden="true" />
        <MediaRow key="popular-movies" v-if="lowerRowsMounted && showHomePopular && (content.popularMovies?.length ?? 0) > 0" :title="t('home.popularMovies')">
          <MediaCard v-for="item in content.popularMovies" :key="item.id" :title="item.title"
            :subtitle="item.year ? String(item.year) : undefined" :item-id="item.id" :image-index="item.poster"
            :version="item.updatedAt" :blurhash="item.posterBlurhash" markable @watched="markWatched(item.id)" />
        </MediaRow>
        <MediaRow key="movies" v-if="lowerRowsMounted && showHomeRecent && content.recentMovies.length > 0" :title="t('home.recentMovies')">
          <MediaCard v-for="item in content.recentMovies" :key="item.id" :title="item.title"
            :subtitle="item.year ? String(item.year) : undefined" :item-id="item.id" :image-index="item.poster"
            :version="item.updatedAt" :blurhash="item.posterBlurhash" markable @watched="markWatched(item.id)" />
        </MediaRow>
        <MediaRow key="popular-shows" v-if="lowerRowsMounted && showHomePopular && (content.popularShows?.length ?? 0) > 0" :title="t('home.popularTvShows')">
          <MediaCard v-for="item in content.popularShows" :key="item.id" :title="item.title"
            :subtitle="item.year ? String(item.year) : undefined" :item-id="item.id" :image-index="item.poster"
            :version="item.updatedAt" :blurhash="item.posterBlurhash" markable @watched="markWatched(item.id)" />
        </MediaRow>
        <MediaRow key="shows" v-if="lowerRowsMounted && showHomeRecent && content.recentShows.length > 0" :title="t('home.recentTvShows')">
          <MediaCard v-for="item in content.recentShows" :key="item.id" :title="item.title"
            :subtitle="item.year ? String(item.year) : undefined" :item-id="item.id" :image-index="item.poster"
            :version="item.updatedAt" :blurhash="item.posterBlurhash" markable @watched="markWatched(item.id)" />
        </MediaRow>
        <MediaRow key="music-recommendations" v-if="lowerRowsMounted && showHomeRecommended && musicRecommendations.length > 0"
          :title="t('home.musicRecommendations')">
          <template #actions><Button v-if="hasDismissedRecommendations && !recommendations.length" type="button"
              class="grid size-8 place-items-center rounded border-0 bg-transparent p-0 text-flixer-muted hover:bg-white/10 hover:text-white"
              :title="t('recommendationReview.title')" :aria-label="t('recommendationReview.title')"
              @click="void reviewRecommendations()">
              <Icon icon="lucide:eye-off" class="size-4" aria-hidden="true" />
            </Button></template>
          <MediaCard v-for="item in musicRecommendations" :key="item.id" variant="square" :title="item.title"
            :subtitle="item.year ? String(item.year) : undefined" :item-id="item.id" :image-index="item.poster"
            :version="item.updatedAt" :blurhash="item.posterBlurhash" dismissible @dismiss="dismissRecommendation(item.id)" />
        </MediaRow>
        <section v-if="lowerRowsMounted && hasDismissedRecommendations && !recommendations.length && !musicRecommendations.length"
          key="recommendation-review" class="page-gutter flex items-center gap-3">
          <h2 class="text-xl font-semibold text-white">{{ t('home.recommendedForYou') }}</h2><Button type="button"
            class="grid size-8 place-items-center rounded border-0 bg-transparent p-0 text-flixer-muted hover:bg-white/10 hover:text-white"
            :title="t('recommendationReview.title')" :aria-label="t('recommendationReview.title')"
            @click="void reviewRecommendations()">
            <Icon icon="lucide:eye-off" class="size-4" aria-hidden="true" />
          </Button>
        </section>
        <MediaRow key="popular-music" v-if="lowerRowsMounted && showHomePopular && (content.popularAlbums?.length ?? 0) > 0" :title="t('home.popularMusic')">
          <MediaCard v-for="item in content.popularAlbums" :key="item.id" variant="square" :title="item.title"
            :subtitle="item.year ? String(item.year) : undefined" :item-id="item.id" :image-index="item.poster"
            :version="item.updatedAt" :blurhash="item.posterBlurhash" />
        </MediaRow>
        <MediaRow key="music" v-if="lowerRowsMounted && showHomeRecent && content.recentAlbums.length > 0" :title="t('home.recentMusic')">
          <MediaCard v-for="item in content.recentAlbums" :key="item.id" variant="square" :title="item.title"
            :subtitle="item.year ? String(item.year) : undefined" :item-id="item.id" :image-index="item.poster"
            :version="item.updatedAt" :blurhash="item.posterBlurhash" />
        </MediaRow>
        <MediaRow key="popular-books" v-if="lowerRowsMounted && showHomePopular && (content.popularBooks?.length ?? 0) > 0" :title="t('home.popularBooks')">
          <MediaCard v-for="item in content.popularBooks" :key="item.id" :title="item.title"
            :subtitle="item.year ? String(item.year) : undefined" :item-id="item.id" :image-index="item.poster"
            :version="item.updatedAt" :blurhash="item.posterBlurhash" />
        </MediaRow>
        <MediaRow key="books" v-if="lowerRowsMounted && showHomeRecent && (content.recentBooks?.length ?? 0) > 0" :title="t('home.recentBooks')">
          <MediaCard v-for="item in content.recentBooks" :key="item.id" :title="item.title"
            :subtitle="item.year ? String(item.year) : undefined" :item-id="item.id" :image-index="item.poster"
            :version="item.updatedAt" :blurhash="item.posterBlurhash" />
        </MediaRow>
      </TransitionGroup>
      <p v-if="recommendationsUnavailable" class="page-gutter -mt-2 text-sm text-flixer-muted" role="status">
        {{ t('home.aiLoadError') }}
      </p>
    </main>

    <MobileTabBar v-if="!isTvMode" :tabs="mobileTabs" />
  </div>
</template>

<style>
html.flixer-tv .tv-home-rows {
  padding-bottom: 100vh;
}

.home-row-move,
.home-row-leave-active {
  transition:
    transform 0.3s ease,
    opacity 0.25s ease;
}

.home-row-leave-active {
  position: absolute;
  inset-inline: 0;
}

.home-row-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {

  .home-row-move,
  .home-row-leave-active {
    transition: none;
  }
}
</style>
