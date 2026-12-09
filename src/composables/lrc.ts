export interface LyricLine {
  /** Start time in seconds; null for unsynced lines. */
  time: number | null
  text: string
  words?: LyricWord[]
}

export interface LyricWord {
  /** Absolute start time in seconds from an inline karaoke timestamp. */
  time: number
  text: string
}

export interface ParsedLyrics {
  synced: boolean
  lines: LyricLine[]
  attribution?: {
    sourceUrl: string
    submitterName: string
    submitterUrl: string
  }
}

const TIMESTAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g
const META_TAG = /^\[[a-zA-Z]+:[^\]]*\]$/
const KARAOKE_TIMESTAMP = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g
const INSTRUMENTAL_CUE = /^[♪♫♬♩𝅘𝅥𝅮𝅘𝅥𝅯𝅘𝅥𝅰𝅘𝅥𝅱𝅘𝅥𝅲¶]*$/u

function unisonAttribution(source: string): ParsedLyrics['attribution'] {
  const encoded = /^\[unison:([A-Za-z0-9+/=]+)\]$/m.exec(source)?.[1]
  if (!encoded) return undefined
  try {
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))))
    const validLink = (value: unknown, path: string): value is string => {
      if (typeof value !== 'string') return false
      const link = new URL(value)
      return link.origin === 'https://unison.betterlyrics.org' && !link.username && !link.password && link.pathname.startsWith(path) && link.pathname.length > path.length
    }
    if (!data || !validLink(data.sourceUrl, '/song/') || !validLink(data.submitterUrl, '/curator/') || typeof data.submitterName !== 'string' || !data.submitterName.trim()) return undefined
    return { sourceUrl: data.sourceUrl, submitterName: data.submitterName, submitterUrl: data.submitterUrl }
  } catch {
    return undefined
  }
}

function timestampSeconds(minutes: string, seconds: string, fraction: string | undefined, offset: number): number {
  return Math.max(0, Number(minutes) * 60 + Number(seconds) + (fraction ? Number(`0.${fraction}`) : 0) - offset)
}

function parseKaraokeWords(text: string, offset: number): LyricWord[] | undefined {
  const timestamps = [...text.matchAll(KARAOKE_TIMESTAMP)]
  if (timestamps.length === 0) return undefined

  const words: LyricWord[] = []
  for (let index = 0; index < timestamps.length; index++) {
    const timestamp = timestamps[index]
    const start = timestamp.index! + timestamp[0].length
    const end = timestamps[index + 1]?.index ?? text.length
    const wordText = `${index === 0 ? text.slice(0, timestamp.index) : ''}${text.slice(start, end)}`
    if (!wordText) continue
    words.push({
      time: timestampSeconds(timestamp[1], timestamp[2], timestamp[3], offset),
      text: wordText,
    })
  }
  return words.length > 0 ? words : undefined
}

export const MIN_INSTRUMENTAL_GAP_SECONDS = 5

/** Returns true for empty LRC cues and lines containing only musical note symbols. */
export function isInstrumentalCue(text: string): boolean {
  return INSTRUMENTAL_CUE.test(text.trim())
}

/** Returns true when an instrumental cue represents a long gap before the next lyric line. */
export function isLongInstrumentalCue(lines: LyricLine[], index: number, minGapSeconds = MIN_INSTRUMENTAL_GAP_SECONDS): boolean {
  const cue = lines[index]
  if (!cue || cue.time === null || !isInstrumentalCue(cue.text)) return false
  if (index > 0 && isInstrumentalCue(lines[index - 1].text)) return false

  const nextLyric = lines.slice(index + 1).find((line) => !isInstrumentalCue(line.text) && line.time !== null)
  if (!nextLyric || nextLyric.time === null) return false
  return nextLyric.time - cue.time >= minGapSeconds
}

/** Parses LRC text (including multi-timestamp lines and the [offset:] tag). Plain text becomes unsynced lines. */
export function parseLrc(source: string): ParsedLyrics {
  const attribution = unisonAttribution(source)
  const offsetMatch = /\[offset:\s*(-?\d+)\s*\]/i.exec(source)
  const offset = offsetMatch ? Number(offsetMatch[1]) / 1000 : 0
  const synced: LyricLine[] = []
  const plain: LyricLine[] = []

  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || META_TAG.test(line)) continue
    const stamps = [...line.matchAll(TIMESTAMP)]
    const text = line.replace(TIMESTAMP, '').trim()
    const words = parseKaraokeWords(text, offset)
    if (stamps.length === 0) {
      if (words) {
        synced.push({
          time: words[0].time,
          text: words.map((word) => word.text).join('').trim(),
          words,
        })
      } else {
        plain.push({ time: null, text })
      }
      continue
    }

    const lyricText = words ? words.map((word) => word.text).join('').trim() : text
    for (const stamp of stamps) {
      synced.push({
        time: timestampSeconds(stamp[1], stamp[2], stamp[3], offset),
        text: lyricText,
        ...(words ? { words } : {}),
      })
    }
  }

  if (synced.length > 0) {
    synced.sort((a, b) => (a.time ?? 0) - (b.time ?? 0))
    return { synced: true, lines: synced, ...(attribution ? { attribution } : {}) }
  }
  return { synced: false, lines: plain, ...(attribution ? { attribution } : {}) }
}

/** Index of the line being sung at `time`, or -1 before the first line. */
export function activeLineIndex(lines: LyricLine[], time: number): number {
  let low = 0
  let high = lines.length - 1
  let found = -1
  while (low <= high) {
    const mid = (low + high) >> 1
    if ((lines[mid].time ?? 0) <= time) {
      found = mid
      low = mid + 1
    } else {
      high = mid - 1
    }
  }
  return found
}

const emulatedWordLists = new WeakSet<LyricWord[]>()

/** True when a line has explicit word-level timestamps (not emulated from line timing). */
export function isWordSyncedLine(line: LyricLine): boolean {
  return Boolean(line.words?.length && !emulatedWordLists.has(line.words))
}

export function emulateWordTimings(lyrics: ParsedLyrics, duration: number): ParsedLyrics {
  if (!lyrics.synced) return lyrics
  return {
    ...lyrics,
    lines: lyrics.lines.map((line, index) => {
      if (line.time === null || line.words?.length || isInstrumentalCue(line.text)) return line
      const start = line.time
      const next = lyrics.lines.slice(index + 1).find((candidate) => candidate.time !== null && candidate.time > start)
      const end = next?.time ?? duration
      if (!Number.isFinite(end) || end <= start) return line
      const tokens = line.text.match(/\S+\s*|\s+/gu) ?? []
      const weights = tokens.map((token) => Array.from(token.trim()).length)
      const total = weights.reduce((sum, weight) => sum + weight, 0)
      if (total === 0) return line
      let consumed = 0
      const words = tokens.map((text, wordIndex) => {
        const time = start + (consumed / total) * (end - start)
        consumed += weights[wordIndex]
        return { time, text }
      })
      emulatedWordLists.add(words)
      return { ...line, words }
    }),
  }
}

/** Whether a timed word is upcoming, currently active, or already sung. */
export function karaokeWordState(words: LyricWord[], index: number, time: number): 'upcoming' | 'active' | 'complete' {
  const word = words[index]
  if (!word || time < word.time) return 'upcoming'

  const nextDistinctWord = words.slice(index + 1).find((candidate) => candidate.time > word.time)
  return nextDistinctWord && time >= nextDistinctWord.time ? 'complete' : 'active'
}

/** Counts how many instrumental cue dots should be lit before the next lyric line. */
export function instrumentalDotCount(lines: LyricLine[], index: number, time: number): number {
  const cue = lines[index]
  if (!cue || cue.time === null || !isInstrumentalCue(cue.text)) return 0

  const nextLyric = lines.slice(index + 1).find((line) => !isInstrumentalCue(line.text) && line.time !== null)
  if (!nextLyric || nextLyric.time === null || nextLyric.time <= cue.time) return 0

  const progress = Math.max(0, Math.min(1, (time - cue.time) / (nextLyric.time - cue.time)))
  return Math.min(3, Math.floor(progress * 4))
}
