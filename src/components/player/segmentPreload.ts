import type { PlayerSegment } from '../../api'

export const HLS_SEGMENT_SECONDS = 6
export const SKIP_PRELOAD_LEAD_SECONDS = 15
export const SKIP_PRELOAD_END_GUARD_SECONDS = 1
export const SKIP_PRELOAD_EOF_GUARD_SECONDS = 2

export function buildHlsSegmentUrl(
  streamUrl: string,
  index: number,
  options: { height?: number; audioTrack?: number } = {},
): string {
  const [pathPart, queryPart] = streamUrl.split('?', 2)
  const base = `${pathPart.replace(/\/+$/, '')}/hls/${index}.ts`
  const params = new URLSearchParams(queryPart ?? '')
  if (options.height) params.set('height', String(options.height))
  if (options.audioTrack !== undefined) params.set('audioTrack', String(options.audioTrack))
  const query = params.toString()
  return query ? `${base}?${query}` : base
}

export function hlsSegmentIndicesForTime(
  seconds: number,
  durationSeconds: number,
  count = 2,
): number[] {
  if (!Number.isFinite(seconds) || seconds < 0 || count <= 0) return []
  const maxIndex =
    Number.isFinite(durationSeconds) && durationSeconds > 0
      ? Math.max(0, Math.ceil(durationSeconds / HLS_SEGMENT_SECONDS) - 1)
      : Number.POSITIVE_INFINITY
  const startIndex = Math.floor(seconds / HLS_SEGMENT_SECONDS)
  const indices: number[] = []
  for (let i = 0; i < count; i++) {
    const idx = startIndex + i
    if (idx <= maxIndex) indices.push(idx)
  }
  return indices
}

export function findPreloadableSegments(
  segments: PlayerSegment[],
  positionSeconds: number,
  durationSeconds: number,
  leadSeconds = SKIP_PRELOAD_LEAD_SECONDS,
): PlayerSegment[] {
  if (!Number.isFinite(positionSeconds) || positionSeconds < 0) return []
  return segments.filter((segment) => {
    const start = segment.startMs / 1000
    const end = segment.endMs / 1000
    if (end <= start) return false
    if (Number.isFinite(durationSeconds) && durationSeconds > 0 && end >= durationSeconds - SKIP_PRELOAD_EOF_GUARD_SECONDS) {
      return false
    }
    return positionSeconds >= start - leadSeconds && positionSeconds < end - SKIP_PRELOAD_END_GUARD_SECONDS
  })
}
