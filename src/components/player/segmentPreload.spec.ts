import { describe, expect, it } from 'vitest'
import { buildHlsSegmentUrl, findPreloadableSegments, hlsSegmentIndicesForTime } from './segmentPreload'

describe('buildHlsSegmentUrl', () => {
  it('builds segment URL with height and audioTrack', () => {
    expect(buildHlsSegmentUrl('/streamer/api/v1/streams/tok', 15, { height: 720, audioTrack: 2 }))
      .toBe('/streamer/api/v1/streams/tok/hls/15.ts?height=720&audioTrack=2')
  })

  it('preserves existing query params on streamUrl', () => {
    expect(buildHlsSegmentUrl('/streamer/api/v1/streams/tok?foo=bar', 0))
      .toBe('/streamer/api/v1/streams/tok/hls/0.ts?foo=bar')
  })
})

describe('hlsSegmentIndicesForTime', () => {
  it('returns target and next segment indices', () => {
    expect(hlsSegmentIndicesForTime(90, 1200)).toEqual([15, 16])
    expect(hlsSegmentIndicesForTime(95.8, 1200)).toEqual([15, 16])
  })

  it('clamps to total segment count near end of media', () => {
    expect(hlsSegmentIndicesForTime(56, 60)).toEqual([9])
  })
})

describe('findPreloadableSegments', () => {
  const segments = [
    { startMs: 20_000, endMs: 90_000, type: 'intro' as const, source: 'theintrodb' as const },
    { startMs: 1_140_000, endMs: 1_199_000, type: 'credits' as const, source: 'theintrodb' as const },
  ]

  it('matches segment within 15s lead window and before end guard', () => {
    expect(findPreloadableSegments(segments, 4, 1200)).toEqual([])
    expect(findPreloadableSegments(segments, 5, 1200)).toEqual([segments[0]])
    expect(findPreloadableSegments(segments, 50, 1200)).toEqual([segments[0]])
    expect(findPreloadableSegments(segments, 89.5, 1200)).toEqual([])
  })

  it('ignores credits at the very end of the media', () => {
    expect(findPreloadableSegments(segments, 1_130, 1200)).toEqual([])
  })
})
