<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { discoverRequests, type ExternalMediaCard } from '../api'
import MediaCard from '../components/home/MediaCard.vue'
import MobileTabBar from '../components/home/MobileTabBar.vue'
import { getMobileTabs } from '../composables/homeNav'
import { useRequestsConfig } from '../composables/useRequestsConfig'
import { useWindowedList } from '../composables/useWindowedList'

const { t } = useI18n()
const tabs = computed(getMobileTabs)
const config = useRequestsConfig()
const sections = ['trending', 'movies', 'tv', 'upcoming', 'music'] as const
type SectionName = (typeof sections)[number]
const eagerSections: readonly SectionName[] = ['trending', 'movies']
const lazySections = new Set<SectionName>(['tv', 'upcoming', 'music'])
const rows = ref<Record<string, ExternalMediaCard[]>>({})
const sectionState = ref<Record<SectionName, 'idle' | 'loading' | 'done'>>({
  trending: 'idle',
  movies: 'idle',
  tv: 'idle',
  upcoming: 'idle',
  music: 'idle',
})
const loading = ref(true)
const hasAnyRows = computed(() => Object.values(rows.value).some((row) => row.length))
const hasPendingLazy = computed(() => config.enabled.value && [...lazySections].some((section) => sectionState.value[section] !== 'done'))

const windowed = Object.fromEntries(
  sections.map((section) => [
    section,
    useWindowedList(computed(() => rows.value[section] ?? []), 24),
  ]),
) as Record<SectionName, ReturnType<typeof useWindowedList<ExternalMediaCard>>>

let sectionObserver: IntersectionObserver | undefined
const observedElements = new WeakMap<Element, SectionName>()

async function fetchSection(section: SectionName) {
  if (sectionState.value[section] !== 'idle') return
  sectionState.value[section] = 'loading'
  const items = await discoverRequests(section).catch(() => [])
  rows.value = { ...rows.value, [section]: items }
  sectionState.value[section] = 'done'
}

function observeSection(section: SectionName, el: unknown) {
  if (!lazySections.has(section) || sectionState.value[section] !== 'idle') return
  const element = el as HTMLElement | null
  if (!element) return
  if (typeof IntersectionObserver === 'undefined') {
    void fetchSection(section)
    return
  }
  if (!sectionObserver) {
    sectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const targetSection = observedElements.get(entry.target)
          sectionObserver?.unobserve(entry.target)
          if (targetSection) void fetchSection(targetSection)
        }
      },
      { rootMargin: '600px' },
    )
  }
  observedElements.set(element, section)
  sectionObserver.observe(element)
}

onMounted(async () => {
  await config.load()
  if (!config.enabled.value) {
    loading.value = false
    return
  }
  // Rows appear as they arrive so one slow upstream section doesn't hold back the rest.
  await Promise.all(
    eagerSections.map(async (section) => {
      await fetchSection(section)
      loading.value = false
    }),
  )
  loading.value = false
})

onBeforeUnmount(() => {
  sectionObserver?.disconnect()
  sectionObserver = undefined
})

function subtitle(item: ExternalMediaCard) {
  const kind = t(`home.itemType.${item.type === 'tv' ? 'series' : item.type === 'music' ? 'album' : 'movie'}`)
  return item.year ? `${kind} · ${item.year}` : kind
}
</script>

<template>
  <div class="min-h-screen overflow-x-hidden bg-flixer-background pb-28 pt-24 text-flixer-text md:pb-12 md:pt-28">

    <main>
      <header class="page-gutter">
        <p class="text-xs font-semibold uppercase tracking-[0.2em] text-flixer-accent">{{ t('requests.discover') }}</p>
        <h1 class="mt-1 text-3xl font-bold tracking-tight text-white sm:text-4xl">{{ t('requests.discover') }}</h1>
        <p class="mt-2 max-w-2xl text-sm leading-6 text-flixer-muted">{{ t('requests.discoverDescription') }}</p>
      </header>
      <div v-if="loading" class="mt-9 space-y-9" role="status" :aria-label="t('common.loading')">
        <section v-for="section in sections" :key="section" class="page-gutter">
          <div class="mb-4 h-6 w-48 animate-pulse rounded bg-white/[0.07]" />
          <div class="flex gap-4 overflow-hidden">
            <div v-for="n in 6" :key="n" class="w-36 shrink-0 animate-pulse sm:w-44">
              <div class="aspect-[2/3] rounded bg-white/[0.06]" />
              <div class="mt-3 h-3 rounded bg-white/[0.06]" />
            </div>
          </div>
        </section>
      </div>
      <div v-else-if="hasAnyRows || hasPendingLazy" class="mt-9 space-y-9">
        <template v-for="section in sections" :key="section">
          <section v-if="rows[section]?.length || (lazySections.has(section) && sectionState[section] !== 'done')"
            :ref="(el) => observeSection(section, el)" class="group/requests-row"
            data-tv-row :aria-label="t(`requests.sections.${section}`)">
            <template v-if="rows[section]?.length">
              <div class="page-gutter mb-4 flex items-end justify-between">
                <div>
                  <h2 class="text-xl font-semibold tracking-tight text-white sm:text-2xl">{{
                    t(`requests.sections.${section}`) }}</h2>
                  <div class="mt-2 h-0.5 w-10 rounded-full bg-flixer-accent/80" />
                </div>
                <span class="text-xs text-flixer-muted">{{ rows[section]?.length }}</span>
              </div>
              <ul
                class="page-gutter flex snap-x gap-4 overflow-x-auto scroll-smooth pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <MediaCard v-for="item in windowed[section].visibleItems.value" :key="`${item.source}:${item.id}`"
                  :variant="item.type === 'music' ? 'square' : 'poster'" :title="item.title" :subtitle="subtitle(item)"
                  :poster-url="item.poster" :request-status="item.status"
                  :to="{ name: 'request-item', params: { type: item.type, id: item.id } }" />
                <li v-if="windowed[section].hasMore.value" :ref="windowed[section].setSentinel" class="w-1 shrink-0" aria-hidden="true" />
              </ul>
            </template>
            <div v-else class="page-gutter">
              <div class="mb-4 h-6 w-48 animate-pulse rounded bg-white/[0.07]" />
              <div class="flex gap-4 overflow-hidden">
                <div v-for="n in 6" :key="n" class="w-36 shrink-0 animate-pulse sm:w-44">
                  <div class="aspect-[2/3] rounded bg-white/[0.06]" />
                  <div class="mt-3 h-3 rounded bg-white/[0.06]" />
                </div>
              </div>
            </div>
          </section>
        </template>
      </div>
      <div v-else
        class="page-gutter mx-auto mt-10 max-w-4xl rounded border border-dashed border-flixer-border bg-flixer-surface/30 px-5 py-14 text-center">
        <p class="text-sm text-flixer-muted">{{ t('requests.noDiscover') }}</p>
      </div>
    </main>
    <MobileTabBar :tabs="tabs" />
  </div>
</template>
