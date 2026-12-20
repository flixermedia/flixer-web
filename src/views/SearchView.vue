<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Checkbox, CheckboxIndicator } from '@ui-sdk/vue/checkbox'
import { createInputController, Input } from '@ui-sdk/vue/input'
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectLabel, SelectTrigger, SelectValue } from '@ui-sdk/vue/select'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { getSearchGenres, searchMedia, searchPluginSections, searchRequests, type ExternalMediaCard, type HomeCard, type RequestMediaType, type SearchFilters } from '../api'
import { useRequestsConfig } from '../composables/useRequestsConfig'
import { pluginSearchType, sanitizeSearchSections, searchItemRoute, type PluginSearchSection } from '../plugins/searchSections'
import MediaCard from '../components/home/MediaCard.vue'
import CardGridSkeleton from '../components/ui/CardGridSkeleton.vue'
import InfiniteScrollSentinel from '../components/ui/InfiniteScrollSentinel.vue'
import MobileTabBar from '../components/home/MobileTabBar.vue'
import RadioStationsSection from '../components/radio/RadioStationsSection.vue'
import { getMobileTabs } from '../composables/homeNav'
import { useInfiniteScroll } from '../composables/useInfiniteScroll'
import { useWindowedList } from '../composables/useWindowedList'
import { catchError } from '../utils/catchError'

const DEBOUNCE_MS = 250
const MIN_LENGTH = 2
const SEARCH_PAGE_SIZE = 36

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const requestsConfig = useRequestsConfig()
const externalResults = ref<ExternalMediaCard[]>([])
const {
  visibleItems: visibleExternalResults,
  hasMore: hasMoreExternal,
  setSentinel: setExternalSentinel,
} = useWindowedList(externalResults, 24)
const pluginSections = ref<PluginSearchSection[]>([])
const pluginItemCount = computed(() => pluginSections.value.reduce((sum, section) => sum + section.items.length, 0))
const mobileTabs = computed(getMobileTabs)

const input = createInputController()
const searchBarRoot = ref<HTMLElement>()
const mobileFiltersOpen = ref(false)
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const TYPES = ['', 'movie', 'series', 'album', 'video']
const SORTS = ['relevance', 'title', 'year', 'added'] as const
const str = (value: unknown) => (typeof value === 'string' ? value : '')
const type = ref(str(route.query.type))
const genre = ref(str(route.query.genre))
const yearFrom = ref(str(route.query.from))
const yearTo = ref(str(route.query.to))
const sort = ref<(typeof SORTS)[number]>(SORTS.find((entry) => entry === route.query.sort) ?? 'relevance')
const unwatched = ref(route.query.unwatched === 'true')
const includeChildren = ref(route.query.includeChildren === 'true')
const genres = ref<string[]>([])
const showFilters = ref(Boolean(type.value || genre.value || yearFrom.value || yearTo.value || unwatched.value || includeChildren.value || route.query.sort))

function year(value: string) {
  const parsed = Number.parseInt(value, 10)
  return Number.isInteger(parsed) && parsed >= 1800 && parsed <= 2200 ? parsed : undefined
}
const filters = computed<SearchFilters>(() => ({
  type: type.value || undefined,
  genre: genre.value || undefined,
  yearFrom: year(yearFrom.value),
  yearTo: year(yearTo.value),
  sort: sort.value,
  unwatched: unwatched.value ? 'true' : undefined,
  includeChildren: includeChildren.value || undefined,
}))
const hasFilters = computed(() => Boolean(type.value || genre.value || year(yearFrom.value) || year(yearTo.value) || unwatched.value))
const activeCount = computed(() => [type.value, genre.value, year(yearFrom.value), year(yearTo.value), unwatched.value, includeChildren.value].filter(Boolean).length)

const hasActivity = computed(() => trimmed.value.length > 0 || hasFilters.value)

function clearFilters() {
  type.value = ''
  genre.value = ''
  yearFrom.value = ''
  yearTo.value = ''
  unwatched.value = false
  includeChildren.value = false
  sort.value = 'relevance'
}

type SearchCard = HomeCard & { searchContext?: string | null }
const results = ref<SearchCard[]>([])
const isLoading = ref(false)
const failed = ref(false)
const hasMoreResults = ref(false)
const loadingMore = ref(false)
const loadMoreFailed = ref(false)
const canLoadMoreResults = computed(() => hasMoreResults.value && !isLoading.value && !loadingMore.value && !loadMoreFailed.value)
const { setSentinel: setResultsSentinel, recheck: recheckResults } = useInfiniteScroll(() => void loadMoreResults(), canLoadMoreResults)

let timer: ReturnType<typeof setTimeout> | undefined
let controller: AbortController | undefined

const trimmed = computed(() => query.value.trim())
const tooShort = computed(() => trimmed.value.length < MIN_LENGTH && !(trimmed.value.length === 0 && hasFilters.value))

async function run(term: string) {
  controller?.abort()
  if (term.length < MIN_LENGTH && !(term.length === 0 && hasFilters.value)) {
    results.value = []
    externalResults.value = []
    pluginSections.value = []
    isLoading.value = false
    failed.value = false
    hasMoreResults.value = false
    loadingMore.value = false
    loadMoreFailed.value = false
    return
  }
  controller = new AbortController()
  isLoading.value = true
  failed.value = false
  hasMoreResults.value = false
  loadingMore.value = false
  loadMoreFailed.value = false
  const externalType: RequestMediaType | undefined =
    type.value === 'movie'
      ? 'movie'
      : type.value === 'series'
        ? 'tv'
        : type.value === 'album'
          ? 'music'
          : type.value === 'book'
            ? 'book'
            : undefined
  const externalAllowed = requestsConfig.config.value?.enabled && requestsConfig.config.value.canRequest && type.value !== 'video'
  const signal = controller.signal
  const pluginType = pluginSearchType(type.value)
  const enabledTypes = requestsConfig.config.value
  // Library results render as soon as they arrive; slower external and plugin sources fill in afterwards.
  externalResults.value = []
  pluginSections.value = []
  const secondary = Promise.all([
    externalAllowed && term.length >= MIN_LENGTH
      ? searchRequests(term, externalType, signal).then(
        (external) => {
          if (signal.aborted) return
          externalResults.value = external.filter((item) =>
            item.type === 'movie'
              ? enabledTypes?.movies
              : item.type === 'tv'
                ? enabledTypes?.tv
                : item.type === 'book'
                  ? enabledTypes?.books
                  : item.type === 'audiobook'
                    ? enabledTypes?.audiobooks
                    : enabledTypes?.music,
          )
        },
        () => undefined,
      )
      : undefined,
    pluginType === null || term.length < MIN_LENGTH
      ? undefined
      : searchPluginSections(term, pluginType, signal).then(
        (sections) => {
          if (!signal.aborted) pluginSections.value = sanitizeSearchSections(sections)
        },
        () => undefined,
      ),
  ])
  const [error, local] = await catchError(searchMedia(term, filters.value, signal, { limit: SEARCH_PAGE_SIZE, offset: 0 }))
  if (error) {
    if ((error as { code?: string }).code === 'ERR_CANCELED') return
    failed.value = true
    results.value = []
    externalResults.value = []
    pluginSections.value = []
  } else {
    results.value = local
    hasMoreResults.value = local.length >= SEARCH_PAGE_SIZE
  }
  isLoading.value = false
  recheckResults()
  await secondary
}

async function loadMoreResults() {
  if (isLoading.value || loadingMore.value || !hasMoreResults.value) return
  const term = trimmed.value
  if (term.length < MIN_LENGTH && !(term.length === 0 && hasFilters.value)) return
  const signal = controller?.signal
  loadingMore.value = true
  loadMoreFailed.value = false
  const [error, local] = await catchError(
    searchMedia(term, filters.value, signal, { limit: SEARCH_PAGE_SIZE, offset: results.value.length }),
  )
  if (error) {
    if ((error as { code?: string }).code === 'ERR_CANCELED') {
      loadingMore.value = false
      return
    }
    loadMoreFailed.value = true
  } else {
    results.value = [...results.value, ...local]
    hasMoreResults.value = local.length >= SEARCH_PAGE_SIZE
  }
  loadingMore.value = false
  recheckResults()
}

watch([query, type, genre, yearFrom, yearTo, sort, unwatched, includeChildren], () => {
  clearTimeout(timer)
  const term = trimmed.value
  const current = filters.value
  const params: Record<string, string> = {}
  if (term) params.q = term
  if (current.type) params.type = current.type
  if (current.genre) params.genre = current.genre
  if (current.yearFrom) params.from = String(current.yearFrom)
  if (current.yearTo) params.to = String(current.yearTo)
  if (current.sort && current.sort !== 'relevance') params.sort = current.sort
  if (current.unwatched) params.unwatched = 'true'
  if (current.includeChildren) params.includeChildren = 'true'
  void router.replace({ name: 'search', query: params })
  timer = setTimeout(() => void run(term), DEBOUNCE_MS)
})

onMounted(() => {
  void nextTick(() => input.focus())
  document.addEventListener('pointerdown', onSearchControlsPointerDown)
  document.addEventListener('keydown', onSearchControlsKeydown)
  void getSearchGenres()
    .then((list) => (genres.value = list))
    .catch(() => undefined)
  void requestsConfig.load().then(() => run(trimmed.value))
})

onBeforeUnmount(() => {
  clearTimeout(timer)
  controller?.abort()
  document.removeEventListener('pointerdown', onSearchControlsPointerDown)
  document.removeEventListener('keydown', onSearchControlsKeydown)
})

function onSearchControlsPointerDown(event: PointerEvent) {
  if (mobileFiltersOpen.value && searchBarRoot.value && !searchBarRoot.value.contains(event.target as Node)) {
    mobileFiltersOpen.value = false
  }
}

function onSearchControlsKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') mobileFiltersOpen.value = false
}

function selectType(value: string) {
  type.value = value
  mobileFiltersOpen.value = false
}

function toggleMobileAdvancedFilters() {
  showFilters.value = !showFilters.value
  mobileFiltersOpen.value = false
}

function externalSubtitle(item: ExternalMediaCard) {
  const key =
    item.type === 'tv'
      ? 'series'
      : item.type === 'music'
        ? 'album'
        : item.type === 'artist'
          ? 'artist'
          : item.type === 'collection'
            ? 'collection'
            : 'movie'
  const typeName = t(`home.itemType.${key}`)
  return item.year ? `${typeName} · ${item.year}` : typeName
}

function subtitleOf(item: SearchCard) {
  const type = t(`home.itemType.${item.type}`)
  return [type, item.year, item.searchContext].filter(Boolean).join(' · ')
}
</script>

<template>
  <div class="min-h-screen overflow-x-hidden bg-flixer-background pb-24 font-sans text-flixer-text md:pb-12">

    <main class="page-gutter relative pt-28 sm:pt-32">
      <div
        class="pointer-events-none absolute inset-x-0 top-0 -z-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.08),transparent_70%)]"
        aria-hidden="true"></div>

      <div class="search-enter relative mx-auto flex max-w-3xl flex-col items-center text-center"
        :class="hasActivity ? 'pt-0' : 'pt-6 sm:pt-12'" style="transition: padding 0.4s ease">
        <h1 class="text-3xl font-bold tracking-tight text-white transition-all duration-500 sm:text-5xl"
          :class="hasActivity ? 'mb-4 !text-2xl sm:!text-3xl' : 'mb-6'">{{ t('search.label') }}</h1>

        <div ref="searchBarRoot" class="relative w-full">
          <form role="search" class="group relative w-full" @submit.prevent="run(trimmed)">
            <Icon icon="lucide:search"
              class="pointer-events-none absolute left-5 top-1/2 size-5 -translate-y-1/2 text-flixer-muted transition-colors group-focus-within:text-white"
              aria-hidden="true" />
            <Input v-model="query" :controller="input" type="search" maxlength="100" autocomplete="off"
              :placeholder="t('search.placeholder')" :aria-label="t('search.label')"
              class="h-auto w-full rounded border border-white/10 bg-white/[0.06] py-4 pl-14 pr-24 text-lg text-white shadow-lg shadow-black/30 backdrop-blur transition duration-300 placeholder:text-flixer-muted focus:border-white/40 focus:bg-white/10 focus:shadow-2xl focus:shadow-black/50 focus:outline-none sm:pr-14" />
            <span v-if="isLoading"
              class="absolute right-16 top-1/2 size-5 -translate-y-1/2 animate-spin rounded-full border-2 border-white/20 border-t-white sm:right-5"
              role="status" :aria-label="t('search.searching')"></span>
            <Button type="button"
              class="absolute right-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded border-0 bg-transparent p-0 text-flixer-muted transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent sm:hidden"
              :aria-label="t('search.filters')" :aria-expanded="mobileFiltersOpen" aria-controls="mobile-search-filters"
              @click="mobileFiltersOpen = !mobileFiltersOpen">
              <Icon icon="lucide:sliders-horizontal" class="size-5" aria-hidden="true" />
              <span v-if="type || activeCount"
                class="absolute right-1.5 top-1.5 size-2 rounded-full bg-flixer-accent"></span>
            </Button>
          </form>
          <div v-if="mobileFiltersOpen" id="mobile-search-filters"
            class="absolute inset-x-0 top-full z-30 mt-2 rounded border border-white/10 bg-flixer-surface/95 p-3 text-left shadow-2xl shadow-black/60 backdrop-blur-xl sm:hidden">
            <div class="grid grid-cols-2 gap-2" role="group" :aria-label="t('search.type')">
              <Button v-for="entry in TYPES" :key="entry" type="button" :aria-pressed="type === entry"
                class="h-auto rounded border px-3 py-2 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
                :class="type === entry ? 'border-white bg-white text-flixer-background hover:bg-white' : 'border-white/15 bg-white/5 text-white/80 hover:border-white/30 hover:bg-white/10'"
                @click="selectType(entry)">
                {{ entry ? t(`home.itemType.${entry}`) : t('search.anyType') }}
              </Button>
            </div>
            <Button type="button"
              class="mt-3 flex h-auto w-full items-center justify-between rounded border border-white/15 bg-white/5 px-3 py-2 text-sm font-medium text-white/80 transition hover:border-white/30 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
              :aria-expanded="showFilters" @click="toggleMobileAdvancedFilters">
              <span>{{ t('search.filters') }}</span>
              <span v-if="activeCount > 0"
                class="grid min-w-5 place-items-center rounded bg-white px-1 text-xs font-bold text-flixer-background">{{
                activeCount }}</span>
            </Button>
          </div>
        </div>

        <div class="mt-4 hidden w-full flex-wrap items-center justify-center gap-2 sm:flex" role="group"
          :aria-label="t('search.type')">
          <Button v-for="entry in TYPES" :key="entry" type="button" :aria-pressed="type === entry"
            class="h-auto rounded border px-3.5 py-1.5 text-sm font-medium transition duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
            :class="type === entry ? 'border-white bg-white text-flixer-background hover:bg-white' : 'border-white/15 bg-white/5 text-white/80 hover:border-white/30 hover:bg-white/10'"
            @click="selectType(entry)">
            {{ entry ? t(`home.itemType.${entry}`) : t('search.anyType') }}
          </Button>
          <Button type="button"
            class="ml-1 inline-flex h-auto items-center gap-1.5 rounded border border-white/15 bg-white/5 px-3.5 py-1.5 text-sm font-medium text-white/80 transition hover:border-white/30 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
            :aria-expanded="showFilters" @click="showFilters = !showFilters">
            <Icon icon="lucide:chevron-down" class="size-4 transition-transform duration-300"
              :class="showFilters ? 'rotate-180' : ''" aria-hidden="true" />
            {{ t('search.filters') }}<span v-if="activeCount > 0"
              class="grid min-w-5 place-items-center rounded bg-white px-1 text-xs font-bold text-flixer-background">{{
              activeCount }}</span>
          </Button>
        </div>

        <div class="grid w-full transition-[grid-template-rows,opacity] duration-300 ease-out"
          :class="showFilters ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'" :inert="!showFilters">
          <div class="overflow-hidden">
            <div
              class="mt-4 grid gap-4 rounded border border-white/10 bg-white/[0.04] p-5 text-left backdrop-blur sm:grid-cols-2">
              <Select v-model:value="genre" virtual-focus class="w-full">
                <SelectLabel class="block text-xs font-medium uppercase tracking-wide text-flixer-muted">{{ t('search.genre') }}</SelectLabel>
                <SelectTrigger
                  class="mt-1.5 inline-flex h-auto w-full items-center justify-between gap-2 rounded border border-white/10 bg-flixer-background px-3 py-2.5 text-sm normal-case tracking-normal text-white shadow-none transition focus-visible:border-white/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent">
                  <SelectValue />
                  <Icon icon="lucide:chevron-down" class="size-4 shrink-0" aria-hidden="true" />
                </SelectTrigger>
                <SelectContent
                  class="z-50 max-h-60 min-w-[var(--anchor-width)] overflow-auto rounded border border-white/10 bg-flixer-background p-1 text-white shadow-xl">
                  <SelectItem value=""
                    class="flex cursor-default items-center justify-between gap-3 rounded px-2 py-1.5 text-sm normal-case tracking-normal outline-none data-highlighted:bg-white/10 data-selected:bg-white/10">
                    {{ t('search.anyGenre') }}
                    <SelectItemIndicator><Icon icon="lucide:check" class="size-4" aria-hidden="true" /></SelectItemIndicator>
                  </SelectItem>
                  <SelectItem v-for="entry in genres" :key="entry" :value="entry"
                    class="flex cursor-default items-center justify-between gap-3 rounded px-2 py-1.5 text-sm normal-case tracking-normal outline-none data-highlighted:bg-white/10 data-selected:bg-white/10">
                    {{ entry }}
                    <SelectItemIndicator><Icon icon="lucide:check" class="size-4" aria-hidden="true" /></SelectItemIndicator>
                  </SelectItem>
                </SelectContent>
              </Select>
              <Select v-model:value="sort" virtual-focus class="w-full">
                <SelectLabel class="block text-xs font-medium uppercase tracking-wide text-flixer-muted">{{ t('search.sort') }}</SelectLabel>
                <SelectTrigger
                  class="mt-1.5 inline-flex h-auto w-full items-center justify-between gap-2 rounded border border-white/10 bg-flixer-background px-3 py-2.5 text-sm normal-case tracking-normal text-white shadow-none transition focus-visible:border-white/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent">
                  <SelectValue />
                  <Icon icon="lucide:chevron-down" class="size-4 shrink-0" aria-hidden="true" />
                </SelectTrigger>
                <SelectContent
                  class="z-50 max-h-60 min-w-[var(--anchor-width)] overflow-auto rounded border border-white/10 bg-flixer-background p-1 text-white shadow-xl">
                  <SelectItem v-for="entry in SORTS" :key="entry" :value="entry"
                    class="flex cursor-default items-center justify-between gap-3 rounded px-2 py-1.5 text-sm normal-case tracking-normal outline-none data-highlighted:bg-white/10 data-selected:bg-white/10">
                    {{ t(`search.sorts.${entry}`) }}
                    <SelectItemIndicator><Icon icon="lucide:check" class="size-4" aria-hidden="true" /></SelectItemIndicator>
                  </SelectItem>
                </SelectContent>
              </Select>
              <label class="text-xs font-medium uppercase tracking-wide text-flixer-muted">
                {{ t('search.yearFrom') }}
                <Input v-model="yearFrom" type="number" inputmode="numeric" min="1800" max="2200"
                  class="mt-1.5 h-auto w-full rounded border border-white/10 bg-flixer-background px-3 py-2.5 text-sm normal-case tracking-normal text-white transition focus:border-white/40 focus:outline-none" />
              </label>
              <label class="text-xs font-medium uppercase tracking-wide text-flixer-muted">
                {{ t('search.yearTo') }}
                <Input v-model="yearTo" type="number" inputmode="numeric" min="1800" max="2200"
                  class="mt-1.5 h-auto w-full rounded border border-white/10 bg-flixer-background px-3 py-2.5 text-sm normal-case tracking-normal text-white transition focus:border-white/40 focus:outline-none" />
              </label>
              <div class="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
                <label class="flex cursor-pointer items-center gap-2.5 text-sm text-white">
                  <Checkbox :checked="unwatched" class="mt-0 size-4 rounded-sm data-checked:border-flixer-accent data-checked:bg-flixer-accent"
                    @update:checked="unwatched = $event === true"><CheckboxIndicator /></Checkbox>
                  {{ t('search.unwatched') }}
                </label>
                <label class="flex cursor-pointer items-center gap-2.5 text-sm text-white">
                  <Checkbox :checked="includeChildren" class="mt-0 size-4 rounded-sm data-checked:border-flixer-accent data-checked:bg-flixer-accent"
                    @update:checked="includeChildren = $event === true"><CheckboxIndicator /></Checkbox>
                  {{ t('search.includeChildren') }}
                </label>
                <Button v-if="hasFilters || includeChildren || sort !== 'relevance'" type="button"
                  class="inline h-auto border-0 bg-transparent p-0 text-sm font-normal text-flixer-muted underline-offset-2 transition hover:bg-transparent hover:text-white hover:underline"
                  @click="clearFilters">{{ t('search.clear') }}</Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="mt-10" aria-live="polite">
        <RadioStationsSection v-if="trimmed" :query="trimmed" :gutter="false" class="mb-8" />
        <p v-if="tooShort" class="text-center text-sm text-flixer-muted">{{ t('search.hint') }}</p>
        <CardGridSkeleton
          v-else-if="isLoading && results.length === 0 && externalResults.length === 0 && pluginItemCount === 0" />
        <p v-else-if="failed && results.length === 0 && externalResults.length === 0 && pluginItemCount === 0"
          class="text-center text-sm text-red-400" role="alert">{{ t('search.error') }}</p>
        <p v-if="!tooShort && !isLoading && results.length === 0 && externalResults.length === 0 && pluginItemCount === 0"
          class="text-center text-sm text-flixer-muted">{{ t('search.noResults', { query: trimmed || genre }) }}</p>
        <div v-if="results.length" :class="isLoading ? 'opacity-60' : ''" class="transition-opacity duration-200">
          <h2 class="mb-5 text-lg font-semibold text-white">{{ t('search.results', {
            count: results.length, query:
              trimmed || genre }) }}</h2>
          <TransitionGroup tag="ul" name="result" data-tv-row data-tv-grid data-tv-scroll="nearest"
            class="relative grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
            <MediaCard v-for="(item, index) in results" :key="item.id" class="!w-auto"
              :style="{ '--i': Math.min(index, 14) }" :variant="item.type === 'album' ? 'square' : 'poster'"
              :title="item.title" :subtitle="subtitleOf(item)" :item-id="item.id"
              :image-index="item.poster ?? item.backdrop" :version="item.updatedAt"
              :blurhash="item.poster !== null ? item.posterBlurhash : item.backdropBlurhash" :locked="item.locked" />
          </TransitionGroup>
          <InfiniteScrollSentinel
            :has-more="hasMoreResults"
            :loading="loadingMore"
            :failed="loadMoreFailed"
            :set-sentinel="setResultsSentinel"
            @retry="void loadMoreResults()"
          />
        </div>
        <section v-if="externalResults.length"
          class="mt-9 rounded border border-flixer-border bg-flixer-surface/35 p-4 sm:mt-12 sm:p-6">
          <div class="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p class="text-xs font-semibold uppercase tracking-[0.16em] text-flixer-accent">{{ t('requests.discover')
                }}</p>
              <h2 class="mt-1 text-lg font-semibold text-white sm:text-xl">{{ t('requests.notInLibrary') }}</h2>
            </div>
            <span class="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs text-flixer-muted">{{
              externalResults.length }}</span>
          </div>
          <ul data-tv-row data-tv-grid data-tv-scroll="nearest"
            class="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] sm:gap-x-4">
            <MediaCard v-for="item in visibleExternalResults" :key="`${item.source}:${item.type}:${item.id}`" class="!w-auto"
              :variant="item.type === 'music' || item.type === 'artist' ? 'square' : 'poster'" :title="item.title"
              :subtitle="externalSubtitle(item)" :poster-url="item.poster" :request-status="item.status"
              :to="{ name: 'request-item', params: { type: item.type, id: item.id } }" />
          </ul>
          <InfiniteScrollSentinel :has-more="hasMoreExternal" :set-sentinel="setExternalSentinel" />
        </section>
        <section v-for="section in pluginSections" :key="section.pluginId + section.title"
          class="mt-9 rounded border border-flixer-border bg-flixer-surface/35 p-4 sm:mt-12 sm:p-6">
          <div class="mb-5 flex flex-wrap items-end justify-between gap-3">
            <h2 class="text-lg font-semibold text-white sm:text-xl">{{ section.title }}</h2>
            <span class="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs text-flixer-muted">{{
              section.items.length }}</span>
          </div>
          <ul data-tv-row data-tv-grid data-tv-scroll="nearest"
            class="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] sm:gap-x-4">
            <MediaCard v-for="(item, index) in section.items" :key="index" class="!w-auto" :variant="item.shape"
              :title="item.title" :subtitle="item.subtitle" :poster-url="item.poster" :badge="item.badge"
              :to="searchItemRoute(section.pluginId, item)" />
          </ul>
        </section>
      </div>
    </main>

    <MobileTabBar :tabs="mobileTabs" />
  </div>
</template>

<style>
@keyframes search-rise {
  from {
    opacity: 0;
    transform: translateY(14px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.search-enter {
  animation: search-rise 0.5s ease-out both;
}

.result-enter-active {
  animation: search-rise 0.45s ease-out both;
  animation-delay: calc(var(--i, 0) * 35ms);
}

.result-leave-active {
  position: absolute;
  transition: opacity 0.2s ease;
}

.result-leave-to {
  opacity: 0;
}

.result-move {
  transition: transform 0.35s ease;
}

.fade-swap-enter-active,
.fade-swap-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.fade-swap-enter-from {
  opacity: 0;
  transform: translateY(8px);
}

.fade-swap-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {

  .search-enter,
  .result-enter-active {
    animation: none;
  }

  .result-move,
  .fade-swap-enter-active,
  .fade-swap-leave-active {
    transition: none;
  }
}
</style>
