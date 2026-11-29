import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import { useWindowedList } from './useWindowedList'

describe('useWindowedList', () => {
  it('slices items to batchSize and appends on loadMore', () => {
    const source = ref(Array.from({ length: 80 }, (_, index) => index))
    const { visibleItems, hasMore, loadMore } = useWindowedList(source, 30)

    expect(visibleItems.value).toHaveLength(30)
    expect(hasMore.value).toBe(true)

    loadMore()
    expect(visibleItems.value).toHaveLength(60)
    expect(hasMore.value).toBe(true)

    loadMore()
    expect(visibleItems.value).toHaveLength(80)
    expect(hasMore.value).toBe(false)
  })

  it('resets limit when source list shrinks or resets', async () => {
    const source = ref(Array.from({ length: 50 }, (_, index) => index))
    const { visibleItems, loadMore, reset } = useWindowedList(source, 20)

    loadMore()
    expect(visibleItems.value).toHaveLength(40)

    source.value = Array.from({ length: 10 }, (_, index) => index)
    await nextTick()
    expect(visibleItems.value).toHaveLength(10)

    source.value = Array.from({ length: 50 }, (_, index) => index)
    await nextTick()
    expect(visibleItems.value).toHaveLength(20)

    loadMore()
    expect(visibleItems.value).toHaveLength(40)
    reset()
    expect(visibleItems.value).toHaveLength(20)
  })
})
