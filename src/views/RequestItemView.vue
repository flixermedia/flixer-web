<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Checkbox, CheckboxIndicator } from '@ui-sdk/vue/checkbox'
import { Input } from '@ui-sdk/vue/input'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import { createMediaRequest, deleteMediaRequest, getExternalMediaDetail, listRequestServices, type ExternalCardType, type ExternalMediaDetail, type MediaRequestView, type RequestMediaType, type RequestServiceView } from '../api'
import { describeRequestError, useProfile } from '../composables/useProfile'
import { notify } from '../composables/notify'
import { useRequestsConfig } from '../composables/useRequestsConfig'
import ClampedText from '../components/ui/ClampedText.vue'
import BlurImage from '../components/ui/BlurImage.vue'
import MediaCard from '../components/home/MediaCard.vue'
import Skeleton from '../components/ui/Skeleton.vue'
import UiSelect from '../components/ui/UiSelect.vue'
import { catchError } from '../utils/catchError'

const { t } = useI18n()
const route = useRoute()
const config = useRequestsConfig()
const { profile, load: loadProfile } = useProfile()
const detail = ref<ExternalMediaDetail | null>(null)
const loading = ref(true)
const submitting = ref(false)
const ownRequest = ref<MediaRequestView | null>(null)
const selectedSeasons = ref<number[]>([])
const services = ref<RequestServiceView[]>([])
const serviceId = ref('')
const rootFolder = ref('')
const type = computed(() => route.params.type as ExternalCardType)
const id = computed(() => String(route.params.id))
const tv = computed(() => type.value === 'tv')
const isGroup = computed(() => type.value === 'collection')
const missingGroupItems = computed(() => (detail.value?.items ?? []).filter((item) => item.status === 'none'))
const selectedAll = computed(() => detail.value?.seasons?.every((season) => season.status === 'none' || selectedSeasons.value.includes(season.number)) ?? false)
const requestAllowed = computed(() => config.config.value?.enabled && config.config.value?.canRequest && (config.config.value?.quota.remaining === null || (config.config.value?.quota.remaining ?? 0) > 0))
const activeStatus = computed(() => ownRequest.value?.status ?? detail.value?.status ?? 'none')
async function load() {
  loading.value = true
  try {
    const requestedType = type.value
    if (!['movie', 'tv', 'music', 'artist', 'collection'].includes(requestedType)) {
      notify.error(describeRequestError(new Error('Invalid media type'), t('requests.detailError')))
      return
    }
    const [error, value] = await catchError(getExternalMediaDetail(requestedType, id.value))
    if (error) {
      notify.error(describeRequestError(error, t('requests.detailError')))
      return
    }
    detail.value = value
    ownRequest.value = detail.value.requests.find((entry) => (entry.requestedBy.id === profile.value?.id || entry.id === detail.value?.requestId) && entry.status !== 'declined') ?? null
    selectedSeasons.value = (detail.value.seasons ?? []).filter((season) => season.status === 'none').map((season) => season.number)
  } finally {
    loading.value = false
  }
}
function toggleAll(checked: boolean) {
  selectedSeasons.value = checked ? (detail.value?.seasons ?? []).filter((season) => season.status === 'none').map((season) => season.number) : []
}
function toggleSeason(number: number, checked: boolean) {
  const selected = selectedSeasons.value
  if (checked === selected.includes(number)) return
  selectedSeasons.value = checked ? [...selected, number] : selected.filter((entry) => entry !== number)
}
async function submit() {
  if (!detail.value || !requestAllowed.value || submitting.value || isGroup.value) return
  submitting.value = true
  try {
    const [error, request] = await catchError(createMediaRequest({ type: type.value as RequestMediaType | 'artist', externalId: detail.value.id || id.value, ...(tv.value && !selectedAll.value ? { seasons: selectedSeasons.value } : {}), ...(serviceId.value ? { serviceId: serviceId.value } : {}), ...(rootFolder.value.trim() ? { rootFolder: rootFolder.value.trim() } : {}) }))
    if (error) {
      notify.error(describeRequestError(error, t('requests.actionError')))
      return
    }
    ownRequest.value = request
    notify.success(t('requests.requested'))
    await config.refresh()
  } finally {
    submitting.value = false
  }
}
async function requestAllMissing() {
  if (!detail.value || !requestAllowed.value || submitting.value || !missingGroupItems.value.length) return
  submitting.value = true
  try {
    for (const item of missingGroupItems.value) {
      if (item.type !== 'movie' && item.type !== 'tv' && item.type !== 'music') continue
      const [error] = await catchError(createMediaRequest({
        type: item.type,
        externalId: item.id,
        ...(serviceId.value ? { serviceId: serviceId.value } : {}),
        ...(rootFolder.value.trim() ? { rootFolder: rootFolder.value.trim() } : {}),
      }))
      if (error) {
        notify.error(describeRequestError(error, t('requests.actionError')))
        break
      }
    }
    notify.success(t('requests.requested'))
    await Promise.all([config.refresh(), load()])
  } finally {
    submitting.value = false
  }
}
async function cancelRequest() {
  if (!ownRequest.value) return
  const [error] = await catchError(deleteMediaRequest(ownRequest.value.id))
  if (error) {
    notify.error(describeRequestError(error, t('requests.actionError')))
    return
  }
  ownRequest.value = null
  await load()
  await config.refresh()
}
onMounted(async () => {
  await Promise.all([config.load(), loadProfile()])
  const isAdmin = config.config.value?.isAdmin
  // The admin-only service list doesn't gate the page, so it loads alongside the item.
  await Promise.all([load(), isAdmin ? listRequestServices().then((list) => { services.value = list }, () => { services.value = [] }) : undefined])
})
watch(
  () => [route.params.type, route.params.id],
  () => {
    void load()
  },
)
</script>

<template>
  <div class="min-h-screen overflow-x-hidden bg-flixer-background pb-24 font-sans text-flixer-text md:pb-12">

    <main v-if="loading" class="page-gutter pt-32" role="status" :aria-label="t('common.loading')" aria-busy="true">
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
    </main>
    <main v-else-if="detail">
      <section class="relative overflow-hidden" :aria-label="detail.title">
        <div v-if="detail.backdrop" class="absolute inset-0">
          <BlurImage :src="detail.backdrop" alt="" img-class="size-full object-cover object-top" />
        </div>
        <div class="absolute inset-0 bg-gradient-to-t from-flixer-background via-flixer-background/70 to-flixer-background/30"></div>
        <div class="absolute inset-0 bg-gradient-to-r from-flixer-background/90 via-flixer-background/40 to-transparent"></div>

        <div class="relative page-gutter flex flex-col gap-8 pb-10 pt-32 sm:flex-row sm:items-end sm:pt-44">
          <div v-if="detail.poster || !detail.backdrop" class="w-40 shrink-0 overflow-hidden rounded border border-flixer-border bg-flixer-surface shadow-2xl shadow-black/60 sm:w-56" :class="detail.type === 'music' ? 'aspect-square' : 'aspect-[2/3]'">
            <BlurImage v-if="detail.poster" :src="detail.poster" :alt="detail.title" img-class="size-full object-cover" />
            <span v-else class="grid size-full place-items-center p-4 text-center text-sm font-medium text-flixer-muted">{{ detail.title }}</span>
          </div>

          <div class="min-w-0 max-w-3xl">
            <h1 class="mt-1 break-words text-4xl font-bold text-white drop-shadow-lg sm:text-5xl">{{ detail.title }}</h1>
            <p v-if="detail.tagline" class="mt-2 text-base italic text-flixer-text/80">{{ detail.tagline }}</p>

            <div class="mt-4 flex flex-wrap items-center gap-3 text-sm">
              <span class="font-medium text-white">{{ t(`home.itemType.${detail.type === 'tv' ? 'series' : detail.type === 'music' ? 'album' : detail.type === 'artist' ? 'artist' : detail.type === 'collection' ? 'collection' : 'movie'}`) }}</span>
              <span v-if="detail.year" class="text-flixer-muted">{{ detail.year }}</span>
              <span v-if="detail.runtimeMinutes" class="text-flixer-muted">{{ detail.runtimeMinutes }} min</span>
              <span v-if="detail.artist" class="text-flixer-muted">{{ detail.artist }}</span>
              <span v-if="detail.rating" class="text-flixer-muted">TMDB {{ detail.rating.toFixed(1) }}</span>
              <span v-if="!isGroup" class="rounded border border-flixer-accent/40 bg-flixer-accent/10 px-2 py-0.5 text-xs font-semibold text-flixer-accent">{{ t(`requests.status.${activeStatus}`) }}</span>
            </div>

            <ul v-if="detail.genres.length" class="mt-3 flex flex-wrap gap-2">
              <li v-for="genre in detail.genres" :key="genre" class="rounded border border-white/20 bg-white/10 px-3 py-1 text-xs text-white">{{ genre }}</li>
            </ul>

            <ClampedText v-if="detail.overview" class="mt-4" :text="detail.overview" :title="detail.title" />
            <p v-else class="mt-4 text-sm text-flixer-muted">{{ t('mediaItem.noOverview') }}</p>

            <p v-if="detail.cast.length" class="mt-4 text-sm text-flixer-muted">
              <span class="font-medium text-flixer-text/80">{{ t('requests.cast') }}:</span> {{ detail.cast.join(' · ') }}
            </p>

            <p v-if="!requestAllowed && !detail.libraryItemId && (activeStatus === 'none' || activeStatus === 'declined')" class="mt-4 max-w-xl rounded border border-amber-400/20 bg-amber-400/10 p-3 text-xs leading-5 text-amber-200">{{ config.config.value?.canRequest ? t('requests.quotaReached') : t('requests.notAllowed') }}</p>
            <p v-else-if="config.config.value?.quota.remaining !== null && config.config.value?.quota.remaining !== undefined && !detail.libraryItemId" class="mt-4 text-xs text-flixer-muted">{{ t('requests.quotaHint', { remaining: config.config.value.quota.remaining }) }}</p>

            <div v-if="isGroup" class="mt-6 flex flex-wrap items-center gap-3">
              <Button v-if="missingGroupItems.length" type="button" :disabled="!requestAllowed || submitting" class="inline-flex h-auto items-center gap-2 rounded border-0 bg-white px-6 py-3 text-sm font-bold text-flixer-background transition hover:bg-white/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:cursor-not-allowed disabled:opacity-50" @click="void requestAllMissing()">
                <Icon icon="lucide:plus" class="size-5" aria-hidden="true" />
                {{ submitting ? t('common.loading') : t('requests.requestAll') }}
              </Button>
            </div>
            <div v-else class="mt-6 flex flex-wrap items-center gap-3">
              <RouterLink v-if="detail.libraryItemId" :to="{ name: 'media-item', params: { id: detail.libraryItemId } }" class="inline-flex items-center gap-2 rounded bg-white px-6 py-3 text-sm font-bold text-flixer-background transition hover:bg-white/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent">
                <Icon icon="lucide:play" class="size-5" aria-hidden="true" />
                {{ t('requests.play') }}
              </RouterLink>
              <Button v-else-if="activeStatus === 'none' || activeStatus === 'declined'" type="button" :disabled="!requestAllowed || submitting || (tv && selectedSeasons.length === 0)" class="inline-flex h-auto items-center gap-2 rounded border-0 bg-white px-6 py-3 text-sm font-bold text-flixer-background transition hover:bg-white/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:cursor-not-allowed disabled:opacity-50" @click="void submit()">
                <Icon icon="lucide:plus" class="size-5" aria-hidden="true" />
                {{ submitting ? t('common.loading') : t('requests.request') }}
              </Button>
              <Button v-else type="button" disabled aria-disabled="true" class="inline-flex h-auto cursor-default items-center gap-2 rounded border border-white/30 bg-white/10 px-6 py-3 text-sm font-bold text-white/80">
                {{ t(`requests.status.${activeStatus}`) }}
              </Button>
              <Button v-if="ownRequest?.status === 'pending'" type="button" class="inline-flex h-auto items-center gap-2 rounded border border-white/30 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" @click="void cancelRequest()">{{ t('requests.cancelRequest') }}</Button>
            </div>
          </div>
        </div>
      </section>

      <div class="space-y-10 pt-4">
        <section v-if="(isGroup || detail.type === 'artist') && detail.items?.length" :aria-label="detail.type === 'artist' ? t('requests.discography') : t('requests.collectionMovies')" class="page-gutter">
          <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
            <h2 class="text-xl font-semibold text-white">{{ detail.type === 'artist' ? t('requests.discography') : t('requests.collectionMovies') }}</h2>
            <span class="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs text-flixer-muted">{{ detail.items.length }}</span>
          </div>
          <ul data-tv-row data-tv-grid data-tv-scroll="nearest" class="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] sm:gap-x-4">
            <MediaCard
              v-for="item in detail.items"
              :key="`${item.source}:${item.type}:${item.id}`"
              class="!w-auto"
              :variant="item.type === 'music' ? 'square' : 'poster'"
              :title="item.title"
              :subtitle="item.year ? String(item.year) : undefined"
              :poster-url="item.poster"
              :request-status="item.status"
              :to="{ name: 'request-item', params: { type: item.type, id: item.id } }"
            />
          </ul>
        </section>

        <section v-if="tv && detail.seasons?.length" :aria-label="t('requests.seasons')" class="page-gutter">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 class="text-xl font-semibold text-white">{{ t('requests.seasons') }}</h2>
            <label class="inline-flex cursor-pointer items-center gap-2 rounded bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/15">
              <Checkbox :checked="selectedAll" :aria-label="t('requests.selectAllSeasons')"
                class="mt-0 size-4 rounded-sm data-checked:border-flixer-accent data-checked:bg-flixer-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent"
                @update:checked="toggleAll($event === true)"><CheckboxIndicator /></Checkbox>
              {{ t('requests.selectAllSeasons') }}
            </label>
          </div>
          <ul class="divide-y divide-flixer-border overflow-hidden rounded border border-flixer-border bg-flixer-surface/40">
            <li v-for="season in detail.seasons" :key="season.number" class="flex items-center gap-3 p-3" :class="season.status !== 'none' ? 'opacity-60' : ''">
              <Checkbox :checked="selectedSeasons.includes(season.number)" :disabled="season.status !== 'none'" :aria-label="season.name"
                class="size-4 shrink-0 rounded-sm data-checked:border-flixer-accent data-checked:bg-flixer-accent data-disabled:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent"
                @update:checked="toggleSeason(season.number, $event === true)"><CheckboxIndicator /></Checkbox>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-semibold text-white">{{ season.name }}</span>
                <span class="block text-xs text-flixer-muted">{{ season.episodeCount }} {{ t('requests.episodes') }}</span>
              </span>
              <span v-if="season.status !== 'none'" class="rounded border border-white/20 bg-white/10 px-2 py-0.5 text-xs text-white">{{ t(`requests.status.${season.status}`) }}</span>
            </li>
          </ul>
        </section>

        <section v-if="detail.tracklist?.length" :aria-label="t('requests.tracklist')" class="page-gutter">
          <h2 class="mb-3 text-xl font-semibold text-white">{{ t('requests.tracklist') }}</h2>
          <ol class="divide-y divide-flixer-border overflow-hidden rounded border border-flixer-border bg-flixer-surface/40">
            <li v-for="(track, index) in detail.tracklist" :key="track" class="flex gap-4 p-3 text-sm">
              <span class="w-6 text-right text-flixer-muted">{{ index + 1 }}</span>
              <span class="text-white">{{ track }}</span>
            </li>
          </ol>
        </section>

        <section v-if="config.config.value?.isAdmin && services.length" :aria-label="t('requests.advanced')" class="page-gutter">
          <h2 class="mb-3 text-xl font-semibold text-white">{{ t('requests.advanced') }}</h2>
          <div class="grid gap-4 rounded border border-flixer-border bg-flixer-surface/40 p-4 sm:grid-cols-2">
            <UiSelect
              v-model="serviceId"
              :label="t('requests.server')"
              :options="[
                { value: '', label: t('requests.defaultServer') },
                ...services.map((service) => ({ value: service.id, label: service.name })),
              ]"
            />
            <label class="block text-xs font-medium text-flixer-muted">{{ t('requests.rootFolder') }}<Input v-model="rootFolder" class="mt-1.5 block h-11 w-full rounded border border-flixer-border bg-flixer-surface/50 px-3.5 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60" /></label>
          </div>
        </section>
      </div>
    </main>
    <div v-else class="page-gutter pt-32 text-flixer-muted">{{ t('requests.detailError') }}</div>
  </div>
</template>
