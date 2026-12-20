<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectLabel, SelectTrigger, SelectValue } from '@ui-sdk/vue/select'
import { openModal } from '@kolirt/vue-modal'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { approveMediaRequest, declineMediaRequest, deleteMediaRequest, listMediaRequests, retryMediaRequest, type MediaRequestView, type RequestMediaType, type RequestStatus } from '../api'
import { notify } from '../composables/notify'
import { describeRequestError } from '../composables/useProfile'
import { useProfile } from '../composables/useProfile'
import { useRequestsConfig } from '../composables/useRequestsConfig'
import { useWsTunnel } from '../composables/useWsTunnel'
import DeclineRequestModal from '../components/DeclineRequestModal.vue'
import MobileTabBar from '../components/home/MobileTabBar.vue'
import BlurImage from '../components/ui/BlurImage.vue'
import InfiniteScrollSentinel from '../components/ui/InfiniteScrollSentinel.vue'
import { getMobileTabs } from '../composables/homeNav'
import { useInfiniteScroll } from '../composables/useInfiniteScroll'
import { catchError } from '../utils/catchError'

const { t } = useI18n()
const config = useRequestsConfig()
const { profile } = useProfile()
const tabs = computed(getMobileTabs)
const isAdmin = ref(false)
const scope = ref<'all' | 'mine'>('mine')
const status = ref<RequestStatus | ''>('')
const type = ref<RequestMediaType | ''>('')
const rows = ref<MediaRequestView[]>([])
const total = ref(0)
const counts = ref<Record<RequestStatus, number>>({ pending: 0, approved: 0, declined: 0, failed: 0, available: 0 })
const busy = ref(false)
const failed = ref(false)
const limit = 24
const offset = ref(0)
const hasMore = computed(() => rows.value.length < total.value)
const canLoadMore = computed(() => hasMore.value && !busy.value && !failed.value)
const { setSentinel, recheck } = useInfiniteScroll(() => void load(true), canLoadMore)
const fetcherProgressByRequest = ref<Record<string, { status: string; progress: number }>>({})
let unsubFetcherMedia: (() => void) | null = null

watch(isAdmin, (admin) => {
  if (admin && !unsubFetcherMedia) {
    unsubFetcherMedia = useWsTunnel().subscribe('fetcher:media', (payload) => {
      const msg = payload as { type?: string; media?: Array<{ requestId?: string | null; downloadStatus?: string | null; downloadProgress?: number | null }> } | null
      if (msg?.type !== 'snapshot' || !Array.isArray(msg.media)) return
      const next: Record<string, { status: string; progress: number }> = {}
      for (const item of msg.media) {
        if (item.requestId && item.downloadStatus) {
          next[item.requestId] = { status: item.downloadStatus, progress: item.downloadProgress ?? 0 }
        }
      }
      fetcherProgressByRequest.value = next
    })
  }
}, { immediate: true })

onBeforeUnmount(() => {
  unsubFetcherMedia?.()
  unsubFetcherMedia = null
})
async function load(append = false) {
  busy.value = true
  failed.value = false
  try {
    const [error, result] = await catchError(listMediaRequests({ scope: scope.value, status: status.value || undefined, type: type.value || undefined, offset: append ? offset.value : 0, limit }))
    if (error) {
      failed.value = true
      notify.error(describeRequestError(error, t('requests.loadError')))
      return
    }
    rows.value = append ? [...rows.value, ...result.items] : result.items
    total.value = result.total
    counts.value = {
      pending: result.counts.pending ?? 0,
      approved: result.counts.approved ?? 0,
      declined: result.counts.declined ?? 0,
      failed: result.counts.failed ?? 0,
      available: result.counts.available ?? 0,
    }
    offset.value = rows.value.length
  } finally {
    busy.value = false
    recheck()
  }
}
async function action(row: MediaRequestView, kind: 'approve' | 'decline' | 'retry' | 'delete') {
  let reason: string | undefined
  if (kind === 'decline') {
    const answer = await openModal<string>(DeclineRequestModal, { props: { title: row.title } }).catch(() => null)
    if (answer === null) return
    reason = answer || undefined
  }
  const operation =
    kind === 'approve' ? approveMediaRequest(row.id).then(() => undefined) :
    kind === 'decline' ? declineMediaRequest(row.id, reason).then(() => undefined) :
    kind === 'retry' ? retryMediaRequest(row.id).then(() => undefined) :
    deleteMediaRequest(row.id).then(() => undefined)
  const [error] = await catchError(operation)
  if (error) {
    notify.error(describeRequestError(error, t('requests.actionError')))
    return
  }
  await load()
}
onMounted(async () => {
  await config.load()
  isAdmin.value = config.config.value?.isAdmin ?? profile.value?.role === 'admin'
  scope.value = isAdmin.value ? 'all' : 'mine'
  await load()
})
watch([scope, status, type], () => {
  void load()
})
</script>

<template>
  <div class="min-h-screen overflow-x-hidden bg-flixer-background pb-28 pt-24 text-flixer-text md:pb-12 md:pt-28">

    <main class="page-gutter">
      <header class="flex flex-wrap items-end justify-between gap-4 border-b border-flixer-border pb-5">
        <div>
          <p class="text-xs font-semibold uppercase tracking-[0.2em] text-flixer-accent">{{ t('requests.title') }}</p>
          <h1 class="mt-1 text-3xl font-bold tracking-tight text-white sm:text-4xl">{{ isAdmin && scope === 'all' ? t('requests.scope.all') : t('requests.scope.mine') }}</h1>
        </div>
        <div v-if="isAdmin" class="inline-flex rounded border border-flixer-border bg-flixer-surface/70 p-1" role="group" :aria-label="t('requests.title')">
          <Button v-for="tab in ['all', 'mine'] as const" :key="tab" type="button" class="h-auto rounded border-0 bg-transparent px-3 py-2 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent sm:px-4 sm:text-sm" :class="scope === tab ? 'bg-white text-flixer-background shadow' : 'text-flixer-muted hover:text-white'" :aria-pressed="scope === tab" @click="scope = tab">{{ t(`requests.scope.${tab}`) }}</Button>
        </div>
      </header>
      <div class="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_11rem] sm:items-center">
        <div class="flex min-w-0 gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" :aria-label="t('requests.allStatuses')">
          <Button v-for="entry in ['', 'pending', 'approved', 'declined', 'failed', 'available'] as const" :key="entry" type="button" class="inline-flex h-auto shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent" :class="status === entry ? 'border-white bg-white text-flixer-background' : 'border-flixer-border bg-flixer-surface/50 text-flixer-muted hover:border-white/30 hover:text-white'" :aria-pressed="status === entry" @click="status = entry">
            <span>{{ entry ? t(`requests.status.${entry}`) : t('requests.allStatuses') }}</span
            ><span v-if="entry" class="rounded-full px-1.5 py-0.5 text-[10px]" :class="status === entry ? 'bg-black/10' : 'bg-white/10'">{{ counts[entry] }}</span>
          </Button>
        </div>
        <div class="w-full">
          <Select v-model:value="type" virtual-focus>
            <SelectLabel class="sr-only">{{ t('requests.allTypes') }}</SelectLabel>
            <SelectTrigger
              class="inline-flex h-auto w-full min-w-0 items-center justify-between gap-2 rounded border border-flixer-border bg-flixer-surface px-3 py-2 text-xs font-semibold text-white shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent">
              <SelectValue />
              <Icon icon="lucide:chevron-down" class="size-4 shrink-0" aria-hidden="true" />
            </SelectTrigger>
            <SelectContent
              class="z-50 max-h-60 min-w-[var(--anchor-width)] overflow-auto rounded border border-flixer-border bg-flixer-surface p-1 text-white shadow-xl">
              <SelectItem value=""
                class="flex cursor-default items-center justify-between gap-3 rounded px-2 py-1.5 text-sm outline-none data-highlighted:bg-white/10 data-selected:bg-white/10">
                {{ t('requests.allTypes') }}
                <SelectItemIndicator><Icon icon="lucide:check" class="size-4" aria-hidden="true" /></SelectItemIndicator>
              </SelectItem>
              <SelectItem value="movie"
                class="flex cursor-default items-center justify-between gap-3 rounded px-2 py-1.5 text-sm outline-none data-highlighted:bg-white/10 data-selected:bg-white/10">
                {{ t('home.itemType.movie') }}
                <SelectItemIndicator><Icon icon="lucide:check" class="size-4" aria-hidden="true" /></SelectItemIndicator>
              </SelectItem>
              <SelectItem value="tv"
                class="flex cursor-default items-center justify-between gap-3 rounded px-2 py-1.5 text-sm outline-none data-highlighted:bg-white/10 data-selected:bg-white/10">
                {{ t('home.itemType.series') }}
                <SelectItemIndicator><Icon icon="lucide:check" class="size-4" aria-hidden="true" /></SelectItemIndicator>
              </SelectItem>
              <SelectItem value="music"
                class="flex cursor-default items-center justify-between gap-3 rounded px-2 py-1.5 text-sm outline-none data-highlighted:bg-white/10 data-selected:bg-white/10">
                {{ t('home.itemType.album') }}
                <SelectItemIndicator><Icon icon="lucide:check" class="size-4" aria-hidden="true" /></SelectItemIndicator>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div v-if="busy && !rows.length" class="mt-6 space-y-3" role="status" :aria-label="t('common.loading')">
        <div v-for="n in 5" :key="n" class="flex animate-pulse items-center gap-4 rounded border border-flixer-border bg-flixer-surface/50 p-3 sm:p-4">
          <div class="h-20 w-14 shrink-0 rounded bg-white/[0.08]" />
          <div class="min-w-0 flex-1 space-y-3">
            <div class="h-4 w-2/5 rounded bg-white/[0.08]" />
            <div class="h-3 w-1/3 rounded bg-white/[0.06]" />
          </div>
          <div class="hidden h-8 w-28 rounded bg-white/[0.06] sm:block" />
        </div>
      </div>
      <ul v-else-if="rows.length" class="mt-6 space-y-3">
        <li v-for="row in rows" :key="row.id" class="group rounded border border-flixer-border bg-flixer-surface/50 p-3 transition hover:border-white/20 hover:bg-flixer-surface/80 sm:p-4">
          <div class="flex flex-wrap items-center gap-3 sm:gap-4">
            <div class="relative h-20 w-14 shrink-0 overflow-hidden rounded border border-white/10 bg-flixer-background sm:h-24 sm:w-16">
              <BlurImage v-if="row.poster" :src="row.poster" loading="lazy" :alt="row.title" img-class="size-full object-cover" />
              <div v-else class="grid size-full place-items-center p-1 text-center text-[10px] text-flixer-muted">{{ row.title }}</div>
              <span class="absolute inset-x-0 bottom-0 h-1" :class="row.status === 'available' ? 'bg-emerald-400' : row.status === 'failed' || row.status === 'declined' ? 'bg-red-400' : row.status === 'approved' ? 'bg-flixer-accent' : 'bg-amber-300'" />
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="truncate text-sm font-semibold text-white sm:text-base">
                  {{ row.title }} <span v-if="row.year" class="font-normal text-flixer-muted">({{ row.year }})</span>
                </h2>
                <span class="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10px] font-semibold text-white/80">{{ t(`requests.status.${row.status}`) }}</span>
                <span v-if="row.status === 'approved' && fetcherProgressByRequest[row.id]?.status === 'downloading'" class="rounded-full border border-flixer-accent/30 bg-flixer-primary/20 px-2.5 py-1 font-mono text-[10px] font-semibold text-flixer-accent">
                  {{ fetcherProgressByRequest[row.id].progress.toFixed(1) }}%
                </span>
              </div>
              <p class="mt-1.5 truncate text-xs text-flixer-muted">
                {{ t(`home.itemType.${row.type === 'tv' ? 'series' : row.type === 'music' ? 'album' : 'movie'}`) }} <span aria-hidden="true">·</span> {{ row.serviceName || t('requests.noService') }}<span v-if="isAdmin"> <span aria-hidden="true">·</span> {{ row.requestedBy.displayName || row.requestedBy.username }}</span>
              </p>
              <p v-if="row.declineReason || row.error" class="mt-1 line-clamp-2 text-xs text-red-300">{{ row.declineReason || row.error }}</p>
            </div>
            <div class="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end" role="group" :aria-label="row.title">
              <template v-if="isAdmin && scope === 'all'"
                ><Button v-if="row.status === 'pending'" type="button" class="h-auto rounded border-0 bg-flixer-primary px-3 py-2 text-xs font-semibold text-white transition hover:bg-flixer-primary/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" @click="void action(row, 'approve')">{{ t('requests.actions.approve') }}</Button><Button v-if="row.status === 'pending'" type="button" class="h-auto rounded border border-white/15 bg-transparent px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" @click="void action(row, 'decline')">{{ t('requests.actions.decline') }}</Button
                ><Button v-if="row.status === 'failed'" type="button" class="h-auto rounded border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-300/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" @click="void action(row, 'retry')">{{ t('requests.actions.retry') }}</Button></template
              ><Button v-if="row.status === 'pending' || isAdmin" type="button" class="h-auto rounded border border-white/10 bg-transparent px-3 py-2 text-xs font-medium text-flixer-muted transition hover:border-red-300/30 hover:text-red-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" @click="void action(row, 'delete')">{{ t('requests.actions.delete') }}</Button>
            </div>
          </div>
        </li>
      </ul>
      <div v-else-if="!busy" class="mt-8 rounded border border-dashed border-flixer-border bg-flixer-surface/30 px-5 py-14 text-center">
        <div class="mx-auto grid size-12 place-items-center rounded-full bg-white/[0.06] text-flixer-muted" aria-hidden="true">
          <Icon icon="lucide:clipboard-list" class="size-6" aria-hidden="true" />
        </div>
        <p class="mt-4 text-sm font-medium text-white">{{ t('requests.empty') }}</p>
      </div>
      <InfiniteScrollSentinel
        :has-more="hasMore"
        :loading="busy && rows.length > 0"
        :failed="failed && rows.length > 0"
        :set-sentinel="setSentinel"
        @retry="void load(true)"
      />
    </main>
    <MobileTabBar :tabs="tabs" />
  </div>
</template>

<style scoped>
@reference "../tailwind.css";

.btn {
  @apply rounded border border-white/15 px-3 py-1.5 text-xs text-white hover:bg-white/10;
}
</style>
