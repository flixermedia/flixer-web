import { computed, onUnmounted, ref } from 'vue'
import { getItemTrailer, type ItemTrailer } from '../api'

const HOVER_DELAY_MS = 400
const MAX_CACHE_ENTRIES = 200

const trailerCache = new Map<string, ItemTrailer | null>()
const activePreviewToken = ref<symbol | null>(null)
const previewMuted = ref(false)

function rememberTrailer(itemId: string, trailer: ItemTrailer | null): void {
  if (trailerCache.has(itemId)) {
    trailerCache.delete(itemId)
  } else if (trailerCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = trailerCache.keys().next().value
    if (oldest !== undefined) trailerCache.delete(oldest)
  }
  trailerCache.set(itemId, trailer)
}

export function clearCardTrailerPreviewCache(): void {
  trailerCache.clear()
  activePreviewToken.value = null
  previewMuted.value = false
}

export function useCardTrailerPreview(canPreview: () => boolean, getItemId: () => string | undefined) {
  const token = Symbol('card-trailer-preview')
  const trailer = ref<ItemTrailer | null>(null)
  const previewReady = ref(false)
  const streamFailed = ref(false)

  let hoverTimer: ReturnType<typeof setTimeout> | null = null
  let abortController: AbortController | null = null
  let hovered = false

  const hasPlayableTrailer = computed(() => Boolean(trailer.value?.streamUrl && !streamFailed.value))
  const previewActive = computed(() => activePreviewToken.value === token && hasPlayableTrailer.value)

  function cancelPending(): void {
    if (hoverTimer !== null) {
      clearTimeout(hoverTimer)
      hoverTimer = null
    }
    if (abortController) {
      abortController.abort()
      abortController = null
    }
  }

  function stopPreview(): void {
    hovered = false
    cancelPending()
    trailer.value = null
    previewReady.value = false
    streamFailed.value = false
    if (activePreviewToken.value === token) {
      activePreviewToken.value = null
    }
  }

  async function startPreview(): Promise<void> {
    const itemId = getItemId()
    if (!hovered || !itemId || !canPreview()) return

    activePreviewToken.value = token
    previewReady.value = false
    streamFailed.value = false

    if (trailerCache.has(itemId)) {
      const cached = trailerCache.get(itemId) ?? null
      if (hovered && activePreviewToken.value === token) {
        trailer.value = cached
        if (!cached?.streamUrl) {
          activePreviewToken.value = null
        }
      }
      return
    }

    abortController = new AbortController()
    const controller = abortController
    try {
      const fetched = await getItemTrailer(itemId, { signal: controller.signal })
      rememberTrailer(itemId, fetched)
      if (!hovered || activePreviewToken.value !== token || controller.signal.aborted) return
      trailer.value = fetched
      if (!fetched?.streamUrl) {
        activePreviewToken.value = null
      }
    } catch {
      if (activePreviewToken.value === token) {
        activePreviewToken.value = null
      }
    } finally {
      if (abortController === controller) {
        abortController = null
      }
    }
  }

  function onPointerEnter(event?: PointerEvent): void {
    if (event?.pointerType === 'touch' || !canPreview() || !getItemId()) return
    if (hovered) return
    hovered = true
    cancelPending()
    hoverTimer = setTimeout(() => {
      hoverTimer = null
      void startPreview()
    }, HOVER_DELAY_MS)
  }

  function onStreamError(): void {
    streamFailed.value = true
    previewReady.value = false
    if (activePreviewToken.value === token) {
      activePreviewToken.value = null
    }
  }

  function toggleMuted(): void {
    previewMuted.value = !previewMuted.value
  }

  async function ensurePlayback(video: HTMLVideoElement | null): Promise<void> {
    if (!video) return
    video.muted = previewMuted.value
    try {
      await video.play()
    } catch {
      if (!previewMuted.value) {
        previewMuted.value = true
        video.muted = true
        await video.play().catch(() => undefined)
      }
    }
  }

  onUnmounted(stopPreview)

  return {
    trailer,
    previewActive,
    previewReady,
    previewMuted,
    streamFailed,
    onPointerEnter,
    onPointerLeave: stopPreview,
    onStreamError,
    toggleMuted,
    ensurePlayback,
  }
}
