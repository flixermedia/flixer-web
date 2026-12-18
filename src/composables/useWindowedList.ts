import { computed, ref, watch, type Ref } from 'vue'
import { useInfiniteScroll } from './useInfiniteScroll'

/**
 * Progressively reveals items from a client-side list as the user scrolls,
 * keeping initial DOM size and image decoding small.
 */
export function useWindowedList<T>(items: Ref<readonly T[] | undefined | null>, batchSize = 36, rootMargin = '600px') {
  const safeItems = computed(() => items.value ?? [])
  const limit = ref(batchSize)
  watch(safeItems, (next, prev) => {
    if (next.length === 0 || (prev && next.length < prev.length)) {
      limit.value = batchSize
    }
  })
  const visibleItems = computed(() => safeItems.value.slice(0, limit.value))
  const hasMore = computed(() => limit.value < safeItems.value.length)

  function loadMore() {
    if (!hasMore.value) return
    limit.value = Math.min(safeItems.value.length, limit.value + batchSize)
  }

  function reset() {
    limit.value = batchSize
  }

  const { setSentinel, recheck } = useInfiniteScroll(loadMore, hasMore, rootMargin)
  return { visibleItems, hasMore, setSentinel, loadMore, reset, recheck }
}
