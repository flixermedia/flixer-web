<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Capacitor } from '@capacitor/core'
import { Share } from '@capacitor/share'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import type { SocialItem } from 'flixer-api-client'
import { Input } from '@ui-sdk/vue/input'
import {
  createVideoCollection,
  deleteVideoCollection,
  getAutomaticCollection,
  getAutomaticCollections,
  getVideoCollection,
  getVideoCollections,
  removeVideoCollectionItem,
  reorderVideoCollection,
  updateVideoCollection,
  type AutomaticCollection,
  type CollectionCover,
  type VideoCollection,
} from '../api/userMedia'
import MediaCard from '../components/home/MediaCard.vue'
import HeroCarousel from '../components/home/HeroCarousel.vue'
import AuthImage from '../components/ui/AuthImage.vue'
import CardGridSkeleton from '../components/ui/CardGridSkeleton.vue'
import UiButton from '../components/ui/UiButton.vue'
import UiCheckbox from '../components/ui/UiCheckbox.vue'
import UiSelect from '../components/ui/UiSelect.vue'
import UiTextarea from '../components/ui/UiTextarea.vue'
import InfiniteScrollSentinel from '../components/ui/InfiniteScrollSentinel.vue'
import MobileTabBar from '../components/home/MobileTabBar.vue'
import { confirmAction } from '../composables/confirm'
import { useWindowedList } from '../composables/useWindowedList'
import { copyToClipboard } from '../utils/clipboard'
import { getMobileTabs } from '../composables/homeNav'
import { notify } from '../composables/notify'
import { isTvMode } from '../platform/tvMode'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const mobileTabs = computed(getMobileTabs)
const id = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''))
const automaticDetail = computed(() => route.name === 'automatic-collection')
const collections = ref<VideoCollection[]>([])
const automaticCollections = ref<AutomaticCollection[]>([])
const collection = ref<{
  id: string
  name: string
  description: string | null
  itemCount: number
  isPublic: boolean
  isOwner: boolean
  items: SocialItem[]
} | null>(null)
const name = ref('')
const loading = ref(false)
const busy = ref(false)
const failed = ref(false)
const editing = ref(false)
const editName = ref('')
const editDescription = ref('')
const createOpen = ref(false)
const filter = ref<'all' | 'automatic' | 'custom'>('all')
const search = ref('')
const sort = ref<'name' | 'count'>('name')
let loadSequence = 0

const inputClass =
  'h-11 rounded border border-flixer-border bg-flixer-surface/50 px-3.5 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60'

type CollectionCard = {
  id: string
  name: string
  itemCount: number
  cover: CollectionCover | null
  kind: 'automatic' | 'custom'
  isPublic?: boolean
}
const visibleCollections = computed<CollectionCard[]>(() => {
  const automatic = automaticCollections.value.map((entry) => ({ ...entry, kind: 'automatic' as const }))
  const custom = collections.value
    .filter((entry) => entry.itemCount !== 1)
    .map((entry) => ({
      ...entry,
      itemCount: entry.visibleItemCount ?? entry.itemCount,
      kind: 'custom' as const,
      cover: entry.cover ?? null,
    }))
  const term = search.value.trim().toLocaleLowerCase(locale.value)
  return [...automatic, ...custom]
    .filter(
      (entry) =>
        entry.itemCount !== 1 &&
        (filter.value === 'all' || entry.kind === filter.value) &&
        (!term || entry.name.toLocaleLowerCase(locale.value).includes(term)),
    )
    .sort(
      (left, right) =>
        (sort.value === 'count' ? right.itemCount - left.itemCount : 0) ||
        left.name.localeCompare(right.name, locale.value, { sensitivity: 'base', numeric: true }),
    )
})

const collectionItems = computed(() => collection.value?.items ?? [])
const {
  visibleItems: windowedCollections,
  hasMore: hasMoreCollections,
  setSentinel: setCollectionsSentinel,
} = useWindowedList(visibleCollections, 36)
const {
  visibleItems: windowedItems,
  hasMore: hasMoreItems,
  setSentinel: setItemsSentinel,
} = useWindowedList(collectionItems, 36)

const carouselItems = computed(() =>
  visibleCollections.value
    .filter((entry) => entry.cover !== null)
    .slice(0, 5)
    .map((entry) => {
      const cover = entry.cover!
      return {
        id: entry.id,
        title: entry.name,
        updatedAt: cover.version,
        label: entry.kind === 'automatic' ? t('collectionsPage.automatic') : t('collectionsPage.title'),
        detail: t('collectionsPage.itemCount', { count: entry.itemCount }, entry.itemCount),
        imageItemId: cover.itemId,
        imageIndex: cover.index,
        squareArtwork: true,
        to: { name: entry.kind === 'automatic' ? 'automatic-collection' : 'video-collections', params: { id: entry.id } },
      }
    }),
)

const heroItems = computed(() => (collection.value?.items ?? []).filter((item) => item.imageItemId && item.imageIndex !== null))
const leadItem = computed(() => heroItems.value[0] ?? null)

function collectionSubtitle(entry: CollectionCard) {
  const kind = entry.kind === 'automatic' ? t('collectionsPage.automatic') : t(entry.isPublic ? 'userMedia.public' : 'userMedia.private')
  return `${kind} · ${t('collectionsPage.itemCount', { count: entry.itemCount }, entry.itemCount)}`
}

async function load() {
  const current = ++loadSequence
  loading.value = true
  failed.value = false
  editing.value = false
  try {
    if (id.value) {
      const result = automaticDetail.value
        ? { ...(await getAutomaticCollection(id.value)), description: null, isPublic: false, isOwner: false }
        : await getVideoCollection(id.value)
      if (current === loadSequence) collection.value = result
    } else {
      const [automatic, custom] = await Promise.allSettled([getAutomaticCollections(), getVideoCollections()])
      if (current !== loadSequence) return
      collection.value = null
      automaticCollections.value = automatic.status === 'fulfilled' ? automatic.value : []
      collections.value = custom.status === 'fulfilled' ? custom.value : []
      failed.value = automatic.status === 'rejected' || custom.status === 'rejected'
    }
  } catch {
    if (current === loadSequence) {
      failed.value = true
      collection.value = null
    }
  } finally {
    if (current === loadSequence) loading.value = false
  }
}

async function create() {
  if (!name.value.trim() || busy.value) return
  busy.value = true
  try {
    const result = await createVideoCollection({ name: name.value.trim() })
    name.value = ''
    await router.push({ name: 'video-collections', params: { id: result.id } })
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}

async function togglePublic() {
  if (!collection.value || busy.value) return
  busy.value = true
  try {
    const result = await updateVideoCollection(collection.value.id, { isPublic: !collection.value.isPublic })
    collection.value.isPublic = result.isPublic
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}

async function removeItem(item: SocialItem) {
  if (!collection.value || busy.value) return
  busy.value = true
  try {
    await removeVideoCollectionItem(collection.value.id, item.id)
    collection.value.items = collection.value.items.filter((entry) => entry.id !== item.id)
    collection.value.itemCount = Math.max(0, collection.value.itemCount - 1)
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}

function beginEdit() {
  if (!collection.value) return
  editName.value = collection.value.name
  editDescription.value = collection.value.description ?? ''
  editing.value = true
}

async function saveEdit() {
  if (!collection.value || busy.value || !editName.value.trim()) return
  busy.value = true
  try {
    const updated = await updateVideoCollection(collection.value.id, { name: editName.value.trim(), description: editDescription.value })
    collection.value = { ...collection.value, ...updated }
    editing.value = false
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}

async function move(index: number, direction: -1 | 1) {
  if (!collection.value || busy.value) return
  const target = index + direction
  if (target < 0 || target >= collection.value.items.length) return
  const reordered = [...collection.value.items]
  ;[reordered[index], reordered[target]] = [reordered[target]!, reordered[index]!]
  busy.value = true
  try {
    await reorderVideoCollection(
      collection.value.id,
      reordered.map((item) => item.id),
    )
    collection.value.items = reordered
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}

async function removeCollection() {
  if (!collection.value || busy.value || !(await confirmAction(t('userMedia.deleteConfirm'), { confirmLabel: t('userMedia.delete'), danger: true }))) return
  busy.value = true
  try {
    await deleteVideoCollection(collection.value.id)
    await router.push({ name: 'video-collections' })
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}

async function share() {
  try {
    if (Capacitor.isNativePlatform()) await Share.share({ title: collection.value?.name, url: window.location.href })
    else if (navigator.share) await navigator.share({ title: collection.value?.name, url: window.location.href })
    else {
      const ok = await copyToClipboard(window.location.href)
      if (ok) notify.info(t('userMedia.copied'))
      else failed.value = true
    }
  } catch (error) {
    if (!(error instanceof Error && error.name === 'AbortError')) failed.value = true
  }
}

watch([id, automaticDetail], () => void load(), { immediate: true })
</script>

<template>
  <div class="min-h-screen bg-flixer-background pb-24 font-sans text-flixer-text md:pb-12" :class="{ 'overflow-x-hidden': !isTvMode }">
    <HeroCarousel v-if="!id && isTvMode && (loading || carouselItems.length)" :items="carouselItems" :loading="loading" :tv="true" />

    <template v-if="id && collection">
      <section class="relative overflow-hidden border-b border-flixer-border/60 pt-24 pb-10 sm:pt-28 sm:pb-12">
        <div v-if="leadItem" class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <AuthImage
            :item-id="leadItem.imageItemId!"
            :index="leadItem.imageIndex!"
            :version="leadItem.imageUpdatedAt"
            alt=""
            class="size-full scale-110 object-cover opacity-25 blur-2xl"
          />
          <div class="absolute inset-0 bg-gradient-to-t from-flixer-background via-flixer-background/80 to-flixer-background/40" />
          <div class="absolute inset-0 bg-gradient-to-r from-flixer-background via-flixer-background/65 to-transparent" />
        </div>

        <div class="page-gutter relative">
          <RouterLink
            :to="{ name: 'video-collections' }"
            class="mb-6 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-flixer-muted transition hover:border-white/25 hover:bg-white/10 hover:text-white"
          >
            <Icon icon="lucide:arrow-left" class="size-3.5" aria-hidden="true" />
            {{ t('collectionsPage.back') }}
          </RouterLink>

          <div class="flex flex-col gap-6 sm:flex-row sm:items-end">
            <div class="aspect-[2/3] w-36 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-flixer-surface shadow-2xl sm:w-44">
              <div v-if="heroItems.length >= 4" class="grid size-full grid-cols-2 grid-rows-2 gap-0.5 bg-flixer-background">
                <AuthImage
                  v-for="item in heroItems.slice(0, 4)"
                  :key="item.id"
                  :item-id="item.imageItemId!"
                  :index="item.imageIndex!"
                  :version="item.imageUpdatedAt"
                  alt=""
                  class="size-full object-cover"
                />
              </div>
              <AuthImage
                v-else-if="leadItem"
                :item-id="leadItem.imageItemId!"
                :index="leadItem.imageIndex!"
                :version="leadItem.imageUpdatedAt"
                alt=""
                class="size-full object-cover"
              />
              <div v-else class="grid size-full place-items-center text-flixer-muted">
                <Icon icon="lucide:layers" class="size-10 opacity-50" aria-hidden="true" />
              </div>
            </div>

            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="inline-flex items-center gap-1.5 rounded-full border border-flixer-accent/35 bg-flixer-primary/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-flixer-accent">
                  <Icon :icon="automaticDetail ? 'lucide:sparkles' : 'lucide:folder-heart'" class="size-3" aria-hidden="true" />
                  {{ automaticDetail ? t('collectionsPage.automaticLabel') : t(collection.isPublic ? 'userMedia.public' : 'userMedia.private') }}
                </span>
                <span class="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-0.5 text-xs text-flixer-muted">
                  {{ t('collectionsPage.itemCount', { count: collection.itemCount }, collection.itemCount) }}
                </span>
              </div>

              <h1 class="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">{{ collection.name }}</h1>
              <p v-if="collection.description" class="mt-3 max-w-2xl text-sm leading-relaxed text-flixer-muted">{{ collection.description }}</p>

              <div class="mt-5 flex flex-wrap items-center gap-2.5">
                <RouterLink
                  v-if="collection.items.length"
                  :to="{ name: 'media-item', params: { id: collection.items[0]!.id } }"
                  class="inline-flex h-9 items-center gap-2 rounded bg-white px-5 text-sm font-bold text-flixer-background transition hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent"
                >
                  <Icon icon="lucide:play" class="size-4" aria-hidden="true" />
                  {{ t('mediaItem.play') }}
                </RouterLink>
                <UiButton
                  v-if="automaticDetail || collection.isPublic"
                  variant="outline"
                  size="md"
                  icon="lucide:share-2"
                  @click="void share()"
                >
                  {{ t('userMedia.share') }}
                </UiButton>
                <UiButton
                  v-if="collection.isOwner"
                  variant="outline"
                  size="md"
                  icon="lucide:pencil"
                  @click="beginEdit"
                >
                  {{ t('userMediaOrder.edit') }}
                </UiButton>
                <div v-if="collection.isOwner" class="flex h-9 items-center rounded border border-flixer-border bg-white/[0.04] px-3">
                  <UiCheckbox :model-value="collection.isPublic" :disabled="busy" :label="t('userMedia.public')" @update:model-value="togglePublic" />
                </div>
                <UiButton
                  v-if="collection.isOwner"
                  variant="danger"
                  size="icon-md"
                  icon="lucide:trash-2"
                  :title="t('userMedia.delete')"
                  :aria-label="t('userMedia.delete')"
                  @click="void removeCollection()"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <main class="page-gutter pt-8">
        <div v-if="failed" class="mb-5 flex items-center gap-3 text-sm text-red-400" role="alert">
          <span>{{ t('userMedia.error') }}</span>
          <UiButton variant="secondary" size="sm" @click="load">{{ t('home.retry') }}</UiButton>
        </div>

        <form v-if="editing && collection.isOwner" class="mb-8 grid max-w-lg gap-4 rounded-lg border border-flixer-border bg-flixer-surface/60 p-5" @submit.prevent="saveEdit">
          <label class="block text-xs font-semibold text-flixer-muted">
            {{ t('userMedia.name') }}
            <Input v-model="editName" maxlength="100" :class="inputClass" class="mt-1.5 block w-full" />
          </label>
          <UiTextarea v-model="editDescription" :label="t('userMediaOrder.description')" maxlength="500" rows="3" />
          <div class="flex gap-2">
            <UiButton type="submit" variant="primary" size="md" :disabled="busy || !editName.trim()">{{ t('common.save') }}</UiButton>
            <UiButton type="button" variant="outline" size="md" @click="editing = false">{{ t('common.cancel') }}</UiButton>
          </div>
        </form>

        <p v-if="!collection.items.length" class="rounded border border-flixer-border bg-flixer-surface/35 p-8 text-center text-sm text-flixer-muted">
          {{ t('userMedia.empty') }}
        </p>
        <ul
          v-else
          data-tv-row
          data-tv-grid
          data-tv-scroll="nearest"
          class="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]"
        >
          <MediaCard
            v-for="(item, index) in windowedItems"
            :key="item.id"
            class="!w-auto"
            :title="item.title"
            :subtitle="item.subtitle ?? undefined"
            :item-id="item.imageItemId"
            :image-index="item.imageIndex"
            :version="item.imageUpdatedAt"
            :to="{ name: 'media-item', params: { id: item.id } }"
          >
            <template #actions>
              <div
                v-if="collection?.isOwner"
                class="theme-dark absolute right-2 top-2 flex gap-1 opacity-0 transition group-hover/card:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100"
              >
                <UiButton
                  variant="secondary"
                  size="icon-sm"
                  icon="lucide:chevron-left"
                  class="bg-black/75 hover:bg-black/95"
                  :disabled="busy || index === 0 || collection.itemCount !== collection.items.length"
                  :title="t('userMediaOrder.up')"
                  :aria-label="t('userMediaOrder.up')"
                  @click="void move(index, -1)"
                />
                <UiButton
                  variant="secondary"
                  size="icon-sm"
                  icon="lucide:chevron-right"
                  class="bg-black/75 hover:bg-black/95"
                  :disabled="busy || index === collection.items.length - 1 || collection.itemCount !== collection.items.length"
                  :title="t('userMediaOrder.down')"
                  :aria-label="t('userMediaOrder.down')"
                  @click="void move(index, 1)"
                />
                <UiButton
                  variant="secondary"
                  size="icon-sm"
                  icon="lucide:x"
                  class="bg-black/75 hover:bg-black/95"
                  :disabled="busy"
                  :title="t('userMedia.remove')"
                  :aria-label="t('userMedia.remove')"
                  @click="void removeItem(item)"
                />
              </div>
            </template>
          </MediaCard>
        </ul>
        <InfiniteScrollSentinel :has-more="hasMoreItems" :set-sentinel="setItemsSentinel" />
      </main>
    </template>

    <main v-else :class="isTvMode && !id ? 'page-gutter pt-8' : 'page-gutter pt-28 sm:pt-32'">
      <header class="flex flex-wrap items-end justify-between gap-4 border-b border-flixer-border pb-6">
        <div class="min-w-0">
          <RouterLink
            v-if="id"
            :to="{ name: 'video-collections' }"
            class="mb-2 inline-flex items-center gap-1 text-sm text-flixer-muted hover:text-white"
          >
            <Icon icon="lucide:arrow-left" class="size-4" aria-hidden="true" />
            {{ t('collectionsPage.back') }}
          </RouterLink>
          <div class="flex items-center gap-3">
            <h1 class="text-3xl font-bold tracking-tight text-white">{{ t('collectionsPage.title') }}</h1>
            <span
              v-if="!loading && visibleCollections.length > 0"
              class="rounded border border-flixer-border/80 bg-flixer-surface px-2 py-0.5 text-xs font-medium tabular-nums text-flixer-muted"
            >
              {{ visibleCollections.length.toLocaleString() }}
            </span>
          </div>
        </div>
        <UiButton
          v-if="!id"
          :variant="createOpen ? 'outline' : 'primary'"
          size="md"
          :icon="createOpen ? 'lucide:x' : 'lucide:plus'"
          :aria-expanded="createOpen"
          aria-controls="create-video-collection"
          @click="createOpen = !createOpen"
        >
          {{ t(createOpen ? 'common.cancel' : 'userMedia.create') }}
        </UiButton>
      </header>

      <div v-if="failed" class="mt-5 flex items-center gap-3 text-sm text-red-400" role="alert">
        <span>{{ t('userMedia.error') }}</span>
        <UiButton variant="secondary" size="sm" @click="load">{{ t('home.retry') }}</UiButton>
      </div>

      <CardGridSkeleton v-if="loading" class="mt-6" />

      <template v-else-if="!id">
        <form v-if="createOpen" id="create-video-collection" class="mt-5 flex max-w-lg flex-wrap gap-2" @submit.prevent="create">
          <Input
            v-model="name"
            maxlength="100"
            :class="inputClass"
            class="min-w-0 flex-1"
            :placeholder="t('userMedia.name')"
            :aria-label="t('userMedia.name')"
          />
          <UiButton type="submit" variant="primary" size="md" class="h-11 shrink-0" :disabled="busy || !name.trim()">
            {{ t('userMedia.create') }}
          </UiButton>
        </form>

        <div class="mt-5 flex flex-wrap items-center gap-3">
          <div class="flex h-11 items-center rounded border border-flixer-border bg-flixer-surface/50 p-1" role="group" :aria-label="t('collectionsPage.title')">
            <UiButton
              v-for="entry in (['all', 'automatic', 'custom'] as const)"
              :key="entry"
              variant="ghost"
              size="sm"
              class="h-full font-medium"
              :class="filter === entry ? 'bg-white/15 text-white' : 'text-flixer-muted hover:text-white'"
              :aria-pressed="filter === entry"
              @click="filter = entry"
            >
              {{ t(`collectionsPage.${entry}`) }}
            </UiButton>
          </div>
          <label class="relative min-w-0 flex-1 sm:max-w-xs">
            <Icon icon="lucide:search" class="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-flixer-muted" aria-hidden="true" />
            <Input
              v-model="search"
              type="search"
              :class="inputClass"
              class="w-full pl-10"
              :placeholder="t('collectionsPage.search')"
              :aria-label="t('collectionsPage.search')"
            />
          </label>
          <UiSelect
            v-model="sort"
            class="w-40 shrink-0"
            :aria-label="t('browse.sortBy')"
            :options="[
              { value: 'name', label: t('collectionsPage.sortName') },
              { value: 'count', label: t('collectionsPage.sortCount') },
            ]"
          />
        </div>

        <p v-if="!visibleCollections.length && !failed" class="mt-8 rounded border border-flixer-border bg-flixer-surface/35 p-8 text-center text-sm text-flixer-muted">
          {{ t('collectionsPage.empty') }}
        </p>
        <ul
          v-else
          data-tv-row
          data-tv-grid
          data-tv-scroll="nearest"
          class="mt-6 grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]"
        >
          <MediaCard
            v-for="entry in windowedCollections"
            :key="`${entry.kind}:${entry.id}`"
            class="!w-auto"
            :title="entry.name"
            :subtitle="collectionSubtitle(entry)"
            :item-id="entry.cover?.itemId"
            :image-index="entry.cover?.index"
            :version="entry.cover?.version"
            :to="{ name: entry.kind === 'automatic' ? 'automatic-collection' : 'video-collections', params: { id: entry.id } }"
          />
        </ul>
        <InfiniteScrollSentinel :has-more="hasMoreCollections" :set-sentinel="setCollectionsSentinel" />
      </template>
    </main>
    <MobileTabBar :tabs="mobileTabs" />
  </div>
</template>
