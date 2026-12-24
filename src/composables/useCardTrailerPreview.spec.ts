import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import * as api from '../api'
import { clearCardTrailerPreviewCache, useCardTrailerPreview } from './useCardTrailerPreview'

function mountPreview(canPreview = () => true, itemId: string | undefined = 'item-1') {
  const scope = effectScope()
  let state!: ReturnType<typeof useCardTrailerPreview>
  scope.run(() => {
    state = useCardTrailerPreview(canPreview, () => itemId)
  })
  return { wrapper: { unmount: () => scope.stop() }, state }
}

describe('useCardTrailerPreview', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    clearCardTrailerPreviewCache()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('does not fetch a trailer if the pointer leaves before the hover delay', async () => {
    const spy = vi.spyOn(api, 'getItemTrailer').mockResolvedValue({ key: null, name: 'Trailer', streamUrl: 'https://cdn.example/t.mp4' })
    const { wrapper, state } = mountPreview()

    state.onPointerEnter()
    await vi.advanceTimersByTimeAsync(250)
    state.onPointerLeave()
    await vi.advanceTimersByTimeAsync(400)

    expect(spy).not.toHaveBeenCalled()
    expect(state.previewActive.value).toBe(false)
    wrapper.unmount()
  })

  it('loads and caches the trailer after hovering past the delay, and stops on leave', async () => {
    const spy = vi.spyOn(api, 'getItemTrailer').mockResolvedValue({ key: null, name: 'Trailer', streamUrl: 'https://cdn.example/t.mp4' })
    const { wrapper, state } = mountPreview()

    state.onPointerEnter()
    await vi.advanceTimersByTimeAsync(700)

    expect(spy).toHaveBeenCalledTimes(1)
    expect(state.previewActive.value).toBe(true)
    expect(state.trailer.value?.streamUrl).toBe('https://cdn.example/t.mp4')

    state.onPointerLeave()
    expect(state.previewActive.value).toBe(false)

    // Re-hovering uses the in-memory cache without another API call
    state.onPointerEnter()
    await vi.advanceTimersByTimeAsync(700)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(state.previewActive.value).toBe(true)
    wrapper.unmount()
  })

  it('ignores touch pointers, stops preview on stream error, and falls back to muted if autoplay is blocked', async () => {
    const spy = vi.spyOn(api, 'getItemTrailer').mockResolvedValue({ key: 'dQw4w9WgXcQ', name: 'Trailer', streamUrl: 'https://cdn.example/broken.mp4' })
    const { wrapper, state } = mountPreview()

    state.onPointerEnter({ pointerType: 'touch' } as PointerEvent)
    await vi.advanceTimersByTimeAsync(1000)
    expect(spy).not.toHaveBeenCalled()

    state.onPointerEnter({ pointerType: 'mouse' } as PointerEvent)
    await vi.advanceTimersByTimeAsync(700)
    expect(state.previewActive.value).toBe(true)

    state.onStreamError()
    expect(state.streamFailed.value).toBe(true)
    expect(state.previewActive.value).toBe(false)

    state.toggleMuted()
    expect(state.previewMuted.value).toBe(true)

    const play = vi.fn().mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError')).mockResolvedValueOnce(undefined)
    state.previewMuted.value = false
    await state.ensurePlayback({ muted: false, play } as unknown as HTMLVideoElement)
    expect(play).toHaveBeenCalledTimes(2)
    expect(state.previewMuted.value).toBe(true)
    wrapper.unmount()
  })
})
