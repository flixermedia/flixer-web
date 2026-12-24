<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { Capacitor } from '@capacitor/core'
import { Button } from '@ui-sdk/vue/button'
import { playerActionButton } from './playerActionStyles'
import { configureResilientPlayback, configureWidevinePlayer, createShakaPlayer, destroyShakaPlayer, isCriticalShakaError, isShakaSupported } from './adaptivePlayback'
import { buildHlsSegmentUrl, findPreloadableSegments, hlsSegmentIndicesForTime } from './segmentPreload'
import { useI18n } from 'vue-i18n'
import { buildHlsUrl, buildStreamUrl, detectCompatProfile, getStreamInfo, getSubtitleText, getSubtitleTracks, getTrickplay, listSettings, supportsNativeHls, type PlayMethod, type PlayerChapter, type PlayerSegment, type PlayerSubtitle, type StreamInfo, type Trickplay } from '../../api'
import { useParty } from '../../composables/useParty'
import PartyChat from '../party/PartyChat.vue'
import PartyPanel from '../party/PartyPanel.vue'
import PluginSlotHost from '../plugins/PluginSlotHost.vue'
import { audioTrackLabel, preferredAudioTrack, selectedAudioStreamIndex } from '../../composables/audioTracks'
import { thumbnailAt } from '../../composables/trickplay'
import { cueTextAt, languageName, parseVtt, type SubtitleCue } from '../../composables/subtitles'
import { catchError } from '../../utils/catchError'
import type { ViewingTarget } from '../../api/analytics'
import { ViewingTracker } from './viewingTracker'
import { WebhookPlaybackTracker } from './webhookPlaybackTracker'
import { useBlackBarCrop } from './useBlackBarCrop'
import type { RemotePlaybackCommand } from '../../composables/useRemotePlayback'
import { isTvMode } from '../../platform/tvMode'
import { isTvAdjustmentMode } from '../../platform/tvNavigation'
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from '@ui-sdk/vue/slider'

const props = withDefaults(
  defineProps<{
    streamUrl: string
    info: StreamInfo
    /** Plays a standalone video URL without library-specific streamer features. */
    standalone?: boolean
    cropCategory?: 'trailers' | 'movies' | 'tv'
    analyticsTarget?: ViewingTarget
    live?: boolean
    container?: 'm3u8' | 'mpd'
    title?: string
    autoplay?: boolean
    showBack?: boolean
    /** Offers the in-page corner player toggle. */
    allowMini?: boolean
    /** Shows whether the live guide panel is open. */
    liveGuideOpen?: boolean
    showQueue?: boolean
    queueOpen?: boolean
    /** Compact corner layout: only a small control strip is shown. */
    mini?: boolean
    /** Where playback begins, in seconds. */
    startAt?: number
    chapters?: PlayerChapter[]
    /** Skippable spans such as the intro or credits. */
    segments?: PlayerSegment[]
    /** Automatically skips intros and credits after a five-second countdown. */
    autoSkipIntroCredits?: boolean
    /** Preferred audio language saved in the user's playback settings. */
    defaultAudioLanguage?: string
    /** Preferred subtitle language saved in the user's playback settings. */
    defaultSubtitleLanguage?: string
    /** Preferred playback height saved in the user's playback settings (0 = original). */
    defaultPlaybackHeight?: number
    /** Automatically advance to the next episode when playback ends. */
    autoPlayNextEpisode?: boolean
    /** Allow black-bar auto-cropping when enabled on the server. */
    autoCropBlackBars?: boolean
    /** Label of the episode that follows; enables the countdown button and auto-advance. */
    nextLabel?: string
    /** Bundled VTT subtitles for offline playback. */
    offlineSubtitles?: Array<{ id: string; language: string; label?: string; vtt: string }>
    /** Party guests follow the host, so their own play, pause and seek controls do nothing. */
    locked?: boolean
  }>(),
  { autoplay: true, showBack: false, allowMini: false, liveGuideOpen: false, mini: false, startAt: 0, chapters: () => [], segments: () => [], autoSkipIntroCredits: true, defaultAudioLanguage: '', defaultSubtitleLanguage: '', defaultPlaybackHeight: 0, autoPlayNextEpisode: true, autoCropBlackBars: true, container: 'm3u8' },
)

const emit = defineEmits<{
  back: []
  'toggle-mini': []
  'toggle-live-guide': []
  'toggle-queue': []
  'auto-skip-intro-credits-change': [enabled: boolean]
  next: []
  error: [message: string]
  progress: [position: number, duration: number]
  position: [position: number]
  ready: []
  'crop-aspect-change': [aspect: number | null]
  /** Playback changed (play, pause or seek); used to keep a watch party in sync. */
  control: [state: { action: 'play' | 'pause' | 'seek'; playing: boolean; position: number }]
}>()

const METHOD_LABELS: Record<PlayMethod, string> = {
  DirectPlay: 'player.methodDirectPlay',
  DirectStream: 'player.methodDirectStream',
  Transcode: 'player.methodTranscode',
}

const { t, locale } = useI18n()
const SKIP_SECONDS = 10
const REMOTE_DRIFT_IGNORE_S = 0.15
const REMOTE_DRIFT_SEEK_S = 1
// Transcoded streams need a larger threshold because seeking restarts the rendition.
const REMOTE_DRIFT_S = 2
const REMOTE_DRIFT_RELOAD_S = 6
const REMOTE_RELOAD_COOLDOWN_MS = 10_000
let lastRemoteReload = 0
let remoteSeekTarget: number | null = null
let remoteSeekUntil = 0
let remotePlaybackTarget: boolean | null = null
let remotePlaybackUntil = 0
const HIDE_DELAY_MS = 3000
const TV_HIDE_DELAY_MS = 5000
const ADAPTIVE_START_TIMEOUT_MS = 20_000
const VOLUME_KEY = 'flixer.player.volume'
const SUBTITLE_KEY = 'flixer.player.subtitles'
const AUTO_SKIP_TYPES: PlayerSegment['type'][] = ['recap', 'preview', 'commercial']
const AUTO_SKIP_SEGMENT_TYPES: PlayerSegment['type'][] = ['intro', 'credits']
const AUTO_SKIP_LEAD_SECONDS = 5
// Leaves a moment at the end of a segment so the button doesn't flash up as it finishes.
const SEGMENT_END_GUARD_S = 1

const root = ref<HTMLElement>()
const video = ref<HTMLVideoElement>()
const playButton = ref<{ $el?: HTMLElement } | HTMLButtonElement>()
function focusPlayButton() {
  const el = playButton.value instanceof HTMLElement ? playButton.value : playButton.value?.$el
  el?.focus()
}
const cropEnabled = ref(false)
const cropAllowed = ref(false)
const { frameStyle: cropFrameStyle, videoStyle: cropVideoStyle, contentAspect: cropAspect, unavailable: cropUnavailable, reset: resetCrop } = useBlackBarCrop(video, root, cropEnabled, cropAllowed, () => props.streamUrl)
watch(cropAspect, (aspect) => emit('crop-aspect-change', aspect), { immediate: true })
let cropSettingsRequest = 0

watch(() => props.cropCategory, async (category) => {
  const request = ++cropSettingsRequest
  cropEnabled.value = false
  cropAllowed.value = false
  if (!category) return
  try {
    const settings = await listSettings()
    if (request !== cropSettingsRequest) return
    const setting = settings.find((entry) => entry.key === `player_crop_${category}`)
    if (typeof setting?.value !== 'boolean') throw new Error('Black bar setting is missing or invalid')
    cropAllowed.value = setting.value && props.autoCropBlackBars
    cropEnabled.value = setting.value && props.autoCropBlackBars
  } catch (error) {
    console.warn('[player] could not load black bar settings', error)
  }
}, { immediate: true })
const viewing = new ViewingTracker()
const webhookPlayback = new WebhookPlaybackTracker()
const bar = ref<HTMLElement>()

// Quality 0 means the original resolution.
const height = ref(
  props.defaultPlaybackHeight > 0 && props.info.availableHeights.includes(props.defaultPlaybackHeight)
    ? props.defaultPlaybackHeight
    : 0,
)
// Remuxed/transcoded streams restart at `offset`, so the element's clock is relative to it.
const offset = ref(0)
const current = ref(0)
const bufferedEnd = ref(0)
const nativeDuration = ref(0)
const paused = ref(true)
const waiting = ref(true)
const hasVideoFrame = ref(false)
const hideInitialVideo = computed(() => Capacitor.getPlatform() === 'android' && isTvMode.value && !hasVideoFrame.value)
const ended = ref(false)
const volume = ref(1)
const muted = ref(false)
const controlsVisible = ref(true)
const menuOpen = ref(false)
const partyMenuOpen = ref(false)
const streamInfo = shallowRef(props.info)
const audioTracks = computed(() => props.info.source.audioTracks ?? [])
const selectedAudioTrackIndex = ref<number | null>(preferredAudioTrack(audioTracks.value, props.defaultAudioLanguage)?.index ?? null)
const selectedAudioTrackQuery = computed(() => selectedAudioStreamIndex(audioTracks.value, selectedAudioTrackIndex.value))
const audioTrackOptions = computed(() =>
  audioTracks.value.map((track, index) => ({
    track,
    label: audioTrackLabel(track, locale.value) || t('player.audioTrackNumber', { number: index + 1 }),
  })),
)
const partyState = useParty()
function togglePartyMenu() {
  partyMenuOpen.value = !partyMenuOpen.value
  menuOpen.value = false
  partyState.setChatOpen(false)
}

function toggleChat() {
  partyState.setChatOpen(!partyState.chatOpen.value)
  menuOpen.value = false
  partyMenuOpen.value = false
}

function toggleSettingsMenu() {
  menuOpen.value = !menuOpen.value
  partyMenuOpen.value = false
  partyState.setChatOpen(false)
}

const inVideoParty = computed(() => !props.standalone && partyState.party.value?.kind === 'video')
const isFullscreen = ref(false)
const isPip = ref(false)
const pipSupported = typeof document !== 'undefined' && document.pictureInPictureEnabled === true
const errorMessage = ref('')
const scrubbing = ref(false)
const scrubTime = ref(0)
const hoverTime = ref<number | null>(null)
// Hover previews; null until the streamer has sheets for this video.
const trickplay = shallowRef<Trickplay | null>(null)
const THUMB_WIDTH = 176
let warmedSheets = new Set<number>()

let nativeStart = 0
let hideTimer: ReturnType<typeof setTimeout> | undefined
let progressTimer: ReturnType<typeof setInterval> | undefined
const PROGRESS_INTERVAL_MS = 15000
let frame = 0
let lastPointerType = 'mouse'

const nativeHls = supportsNativeHls()
const shakaSupported = isShakaSupported()
const compat = props.live || props.standalone ? '' : detectCompatProfile()
const isRemoteStream = computed(() => props.streamUrl.includes('/api/v1/playback/remote-stream'))
const directPlay = computed(() => !compat && height.value === 0 && streamInfo.value.playMethod === 'DirectPlay')
const useHls = computed(() => !props.live && !compat && !isRemoteStream.value && (nativeHls || shakaSupported) && !directPlay.value)
const useShaka = computed(() => {
  if (props.live) return shakaSupported && (props.container === 'mpd' || props.container === 'm3u8')
  return useHls.value && shakaSupported
})
// Direct play, native HLS and Shaka all use the browser's own clock and seeking.
const isNative = computed(() => directPlay.value || useHls.value)
const mode = computed<PlayMethod>(() => (height.value > 0 ? 'Transcode' : streamInfo.value.playMethod))
const duration = computed(() => {
  if (isNative.value && Number.isFinite(nativeDuration.value) && nativeDuration.value > 0) return nativeDuration.value
  return props.info.source.durationSeconds
})
const position = computed(() => {
  if (scrubbing.value) return scrubTime.value
  return isNative.value ? current.value : offset.value + current.value
})
const autoSkip = computed(() => props.autoSkipIntroCredits)
const autoSkipped = new Set<string>()
const manualSkipPromptSegments = new Set<string>()
const preloadedSegments = new Set<string>()
let preloadAbort: AbortController | undefined
let preloadVideoCleanup: (() => void) | undefined
const activeSegment = computed(() => {
  const time = position.value
  return props.segments.find((segment) => time >= segment.startMs / 1000 && time < segment.endMs / 1000 - SEGMENT_END_GUARD_S) ?? null
})
const segmentKey = (segment: PlayerSegment) => `${segment.type}:${segment.startMs}`
const autoSkipSegment = computed(() => {
  if (!props.autoSkipIntroCredits || props.locked || scrubbing.value) return null
  const time = position.value
  return (
    props.segments.find((segment) => {
      if (!AUTO_SKIP_SEGMENT_TYPES.includes(segment.type) || autoSkipped.has(segmentKey(segment))) return false
      const start = segment.startMs / 1000
      const end = segment.endMs / 1000 - SEGMENT_END_GUARD_S
      const countdownStart = start <= AUTO_SKIP_LEAD_SECONDS ? 0 : start - AUTO_SKIP_LEAD_SECONDS
      return time >= countdownStart && time < end
    }) ?? null
  )
})
const autoSkipCountdown = computed(() => {
  const segment = autoSkipSegment.value
  if (!segment || manualSkipPromptSegments.has(segmentKey(segment))) return null
  const start = segment.startMs / 1000
  const countdownTarget = start <= AUTO_SKIP_LEAD_SECONDS ? AUTO_SKIP_LEAD_SECONDS : start
  return Math.max(0, Math.ceil(countdownTarget - position.value))
})
const skipButtonSegment = computed(() => autoSkipSegment.value ?? activeSegment.value)
const chapterTicks = computed(() => props.chapters.filter((chapter) => chapter.startMs > 0).map((chapter) => percent(chapter.startMs / 1000)))
const hoverChapter = computed(() => {
  if (hoverTime.value === null) return ''
  const ms = hoverTime.value * 1000
  return props.chapters.find((chapter) => ms >= chapter.startMs && ms < chapter.endMs)?.title ?? ''
})
const qualityOptions = computed(() => [...props.info.availableHeights].sort((a, b) => b - a))

watch(
  () => props.streamUrl,
  () => {
    autoSkipped.clear()
    manualSkipPromptSegments.clear()
  },
)

// Subtitles are drawn by the player so they stay in step when a transcode restarts at an offset.
const subtitleTracks = ref<PlayerSubtitle[]>([])
const subtitleId = ref('')
const subtitleCues = ref<SubtitleCue[]>([])
const playhead = computed(() => (isNative.value ? current.value : offset.value + current.value))
const subtitleText = computed(() => (subtitleId.value ? cueTextAt(subtitleCues.value, playhead.value) : ''))

function subtitleLabel(track: PlayerSubtitle) {
  const name = languageName(track.language, locale.value)
  return track.label ? `${name} (${track.label})` : name
}

async function selectSubtitle(id: string) {
  menuOpen.value = false
  subtitleId.value = id
  subtitleCues.value = []
  const track = subtitleTracks.value.find((candidate) => candidate.id === id)
  try {
    localStorage.setItem(SUBTITLE_KEY, track ? track.language : 'off')
  } catch {
    // Remembering the choice is optional.
  }
  if (!track) return
  const [error, text] = await catchError(Promise.resolve().then(() => getSubtitleText(props.streamUrl, id)))
  if (error) {
    if (subtitleId.value === id) subtitleId.value = ''
    return
  }
  let cues: SubtitleCue[]
  try {
    cues = parseVtt(text)
  } catch {
    if (subtitleId.value === id) subtitleId.value = ''
    return
  }
  if (subtitleId.value === id) subtitleCues.value = cues
}

async function loadTrickplay() {
  if (props.live || props.standalone) {
    trickplay.value = null
    return
  }
  const url = props.streamUrl
  trickplay.value = null
  warmedSheets = new Set()
  const loaded = await getTrickplay(url)
  if (url !== props.streamUrl) return
  trickplay.value = loaded
  if (loaded) void preloadTrickplay(loaded, url)
}

// Fetch every sheet up front, a few at a time, so hovering never waits on the network.
async function preloadTrickplay(loaded: Trickplay, url: string) {
  let next = 0
  const worker = async () => {
    while (next < loaded.manifest.sheets && url === props.streamUrl) {
      const sheet = next++
      if (warmedSheets.has(sheet)) continue
      warmedSheets.add(sheet)
      await new Promise<void>((resolve) => {
        const image = new Image()
        image.onload = image.onerror = () => resolve()
        image.src = loaded.sheetUrl(sheet)
      })
    }
  }
  await Promise.all([worker(), worker(), worker()])
}

// Warm only the image under the pointer; BIF-backed playlists expose one image per frame.
function warmTrickplay(seconds: number) {
  if (!trickplay.value) return
  const sheet = thumbnailAt(trickplay.value.manifest, seconds, THUMB_WIDTH).sheet
  if (warmedSheets.has(sheet)) return
  warmedSheets.add(sheet)
  new Image().src = trickplay.value.sheetUrl(sheet)
}

async function loadSubtitleTracks() {
  if (props.live || props.standalone) {
    subtitleTracks.value = []
    subtitleId.value = ''
    subtitleCues.value = []
    return
  }
  subtitleTracks.value = []
  subtitleId.value = ''
  subtitleCues.value = []
  if (props.offlineSubtitles && props.offlineSubtitles.length > 0) {
    subtitleTracks.value = props.offlineSubtitles.map((s) => ({ id: s.id, language: s.language, label: s.label }))
    const first = props.offlineSubtitles[0]
    if (first) {
      subtitleId.value = first.id
      subtitleCues.value = parseVtt(first.vtt)
    }
    return
  }
  const [error, tracks] = await catchError(Promise.resolve().then(() => getSubtitleTracks(props.streamUrl)))
  if (error) return
  subtitleTracks.value = tracks
  let preferred: string | null = props.defaultSubtitleLanguage || null
  if (!preferred) {
    try {
      preferred = localStorage.getItem(SUBTITLE_KEY)
    } catch {
      // No saved preference.
    }
  }
  if (!preferred || preferred === 'off') return
  const match = subtitleTracks.value.find((track) => track.language === preferred)
  if (match) await selectSubtitle(match.id)
}
const controlsShown = computed(() => !props.mini && (controlsVisible.value || paused.value || menuOpen.value || partyMenuOpen.value || scrubbing.value || !!errorMessage.value))
const showCenterPlay = computed(() => !props.mini && paused.value && !waiting.value && !errorMessage.value)
const hoverPercent = computed(() => (hoverTime.value === null ? 0 : percent(hoverTime.value)))
const hoverThumb = computed(() => {
  if (!trickplay.value || hoverTime.value === null) return null
  const place = thumbnailAt(trickplay.value.manifest, hoverTime.value, THUMB_WIDTH)
  return {
    width: `${place.width}px`,
    height: `${place.height}px`,
    backgroundImage: `url(${trickplay.value.sheetUrl(place.sheet)})`,
    backgroundSize: `${place.sheetWidth}px ${place.sheetHeight}px`,
    backgroundPosition: `-${place.x}px -${place.y}px`,
  }
})

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function percent(seconds: number) {
  return duration.value > 0 ? clamp((seconds / duration.value) * 100, 0, 100) : 0
}

function suppressInitialSkipCountdown(time: number) {
  for (const segment of props.segments) {
    if (!AUTO_SKIP_SEGMENT_TYPES.includes(segment.type)) continue
    const start = segment.startMs / 1000
    const end = segment.endMs / 1000 - SEGMENT_END_GUARD_S
    if (time >= start && time < end) manualSkipPromptSegments.add(segmentKey(segment))
  }
}

function skipSegment(segment = activeSegment.value) {
  if (!segment || props.locked) return
  autoSkipped.add(segmentKey(segment))
  seekTo(segment.endMs / 1000)
}

function setAutoSkip(value: boolean) {
  emit('auto-skip-intro-credits-change', value)
}

function resetSegmentPreload() {
  preloadedSegments.clear()
  preloadAbort?.abort()
  preloadAbort = undefined
  preloadVideoCleanup?.()
  preloadVideoCleanup = undefined
}

async function preloadSegmentDestination(segment: PlayerSegment) {
  if (props.live || props.standalone || isRemoteStream.value) return
  const audioTrack = selectedAudioTrackQuery.value
  const key = `${segmentKey(segment)}:${height.value}:${audioTrack ?? 'default'}`
  if (preloadedSegments.has(key)) return
  preloadedSegments.add(key)

  const targetSeconds = segment.endMs / 1000
  if (useHls.value) {
    const controller = preloadAbort ?? new AbortController()
    preloadAbort = controller
    const indices = hlsSegmentIndicesForTime(targetSeconds, duration.value)
    for (const index of indices) {
      if (controller.signal.aborted) return
      const url = buildHlsSegmentUrl(props.streamUrl, index, {
        height: height.value || undefined,
        audioTrack,
      })
      try {
        const response = await fetch(url, { signal: controller.signal, credentials: 'same-origin' })
        if (!response.ok) return
        await response.arrayBuffer()
      } catch {
        return
      }
    }
    return
  }

  if (directPlay.value) {
    const el = video.value
    const sourceUrl = el?.currentSrc || el?.src
    if (!sourceUrl) return
    preloadVideoCleanup?.()
    const pre = document.createElement('video')
    pre.muted = true
    pre.preload = 'auto'
    pre.playsInline = true
    let cleaned = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const cleanup = () => {
      if (cleaned) return
      cleaned = true
      clearTimeout(timer)
      pre.removeEventListener('loadedmetadata', onMetadata)
      pre.removeEventListener('canplay', cleanup)
      pre.removeEventListener('error', cleanup)
      pre.removeAttribute('src')
      pre.load()
      if (preloadVideoCleanup === cleanup) preloadVideoCleanup = undefined
    }
    const onMetadata = () => {
      const max = duration.value > 0 ? Math.max(0, duration.value - 0.5) : targetSeconds
      pre.currentTime = clamp(targetSeconds, 0, max)
    }
    preloadVideoCleanup = cleanup
    timer = setTimeout(cleanup, 6000)
    pre.addEventListener('loadedmetadata', onMetadata, { once: true })
    pre.addEventListener('canplay', cleanup, { once: true })
    pre.addEventListener('error', cleanup, { once: true })
    pre.src = sourceUrl
    return
  }

  if ((!compat || compat === 'mp3') && height.value === 0) {
    void getStreamInfo(props.streamUrl, { start: targetSeconds, audioTrack, compat }).catch(() => { })
  }
}

watch([position, height, () => props.segments], () => {
  if (props.mini || props.live || props.standalone) return
  for (const segment of findPreloadableSegments(props.segments, position.value, duration.value)) {
    void preloadSegmentDestination(segment)
  }
})

// Each segment auto-skips once, so seeking back into it plays it.
watch(activeSegment, (segment) => {
  if (!segment || !autoSkip.value || props.mini || props.locked || scrubbing.value || !AUTO_SKIP_TYPES.includes(segment.type)) return
  const key = segmentKey(segment)
  if (autoSkipped.has(key)) return
  skipSegment()
})

watch(autoSkipCountdown, (countdown) => {
  const segment = autoSkipSegment.value
  if (countdown !== 0 || !segment) return
  skipSegment(segment)
})

function format(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  const h = Math.floor(whole / 3600)
  const m = Math.floor((whole % 3600) / 60)
  const s = String(whole % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

function tryPlay() {
  void video.value?.play().catch(() => { })
}

let loadToken = 0
let adaptivePlayer: ReturnType<typeof createShakaPlayer> | undefined
let adaptivePlayerDestroy: Promise<void> = Promise.resolve()
let adaptiveStartupTimer: ReturnType<typeof setTimeout> | undefined

const MAX_AUTO_RECOVERIES = 5
const STALL_RECOVERY_DELAY_MS = 20_000
let recoveryAttempt = 0
let recoveryTimer: ReturnType<typeof setTimeout> | undefined
let stallRecoveryTimer: ReturnType<typeof setTimeout> | undefined
let lastProgressPosition = 0

function clearRecoveryTimers() {
  clearTimeout(recoveryTimer)
  recoveryTimer = undefined
  clearTimeout(stallRecoveryTimer)
  stallRecoveryTimer = undefined
}

function scheduleStallRecovery() {
  clearTimeout(stallRecoveryTimer)
  stallRecoveryTimer = setTimeout(() => {
    if (!waiting.value || paused.value || ended.value || errorMessage.value) return
    attemptAutoRecovery('Stream stalled', true)
  }, STALL_RECOVERY_DELAY_MS)
}

function attemptAutoRecovery(reason: string, shouldResume: boolean): boolean {
  if (recoveryAttempt >= MAX_AUTO_RECOVERIES) return false
  recoveryAttempt += 1
  const attempt = recoveryAttempt
  const token = loadToken
  const resumeAt = Math.max(0, position.value || current.value || props.startAt || 0)
  const delayMs = Math.min(8000, 1000 * Math.pow(2, attempt - 1))

  clearRecoveryTimers()
  clearTimeout(adaptiveStartupTimer)
  adaptiveStartupTimer = undefined
  errorMessage.value = ''
  waiting.value = true
  console.warn(`[player] ${reason}; auto-recovering (${attempt}/${MAX_AUTO_RECOVERIES}) in ${delayMs}ms at ${resumeAt.toFixed(1)}s`)

  recoveryTimer = setTimeout(() => {
    recoveryTimer = undefined
    if (token !== loadToken) return
    void loadSource({ start: resumeAt, resume: shouldResume })
  }, delayMs)
  return true
}

async function destroyAdaptivePlayer() {
  const player = adaptivePlayer
  adaptivePlayer = undefined
  if (player) {
    adaptivePlayerDestroy = destroyShakaPlayer(player).catch((error: unknown) => {
      console.warn('Could not stop adaptive playback', error)
    })
  }
  await adaptivePlayerDestroy
}

async function loadSource(opts: { start?: number; height?: number; resume?: boolean } = {}): Promise<boolean> {
  const el = video.value
  if (!el) return false
  const token = ++loadToken
  resetSegmentPreload()
  const resume = opts.resume ?? !el.paused
  if (opts.height !== undefined) height.value = opts.height
  let start = Math.max(0, opts.start ?? 0)

  el.playbackRate = 1
  errorMessage.value = ''
  waiting.value = true
  ended.value = false

  const previousInfo = streamInfo.value
  let nextInfo = props.info
  const audioTrack = selectedAudioTrackQuery.value
  const needsKeyframe = !props.live && (!compat || compat === 'mp3') && height.value === 0 && start > 0 && (compat === 'mp3' || previousInfo.playMethod !== 'DirectPlay')
  if (!props.live && (audioTrack !== undefined || needsKeyframe)) {
    const [error, inspected] = await catchError(Promise.resolve().then(() => getStreamInfo(props.streamUrl, { height: height.value || undefined, start, audioTrack, compat })))
    if (token !== loadToken) return false
    if (error) {
      if (audioTrack !== undefined) {
        console.error('Could not inspect the selected audio track', error)
        streamInfo.value = previousInfo
        errorMessage.value = t('player.audioTrackUnavailable')
        waiting.value = false
        return false
      }
    } else {
      nextInfo = inspected
    }
  }
  streamInfo.value = nextInfo

  // A stream-copy seek starts at the previous keyframe, so use the real start for the clock and subtitles.
  if (!isNative.value && height.value === 0 && start > 0 && typeof nextInfo.keyframeStart === 'number' && nextInfo.keyframeStart <= start) {
    start = nextInfo.keyframeStart
  }
  if (isNative.value) {
    nativeStart = useShaka.value ? 0 : start
    offset.value = 0
    current.value = start
  } else {
    nativeStart = 0
    offset.value = start
    current.value = 0
  }
  bufferedEnd.value = start

  clearRecoveryTimers()
  clearTimeout(adaptiveStartupTimer)
  adaptiveStartupTimer = undefined
  hasVideoFrame.value = false
  await destroyAdaptivePlayer()
  if (token !== loadToken) return false
  if (useShaka.value) {
    if (!shakaSupported) {
      errorMessage.value = t('player.videoCouldNotPlay')
      waiting.value = false
      emit('error', errorMessage.value)
      return false
    }

    let failed = false
    const failAdaptivePlayback = () => {
      if (token !== loadToken || failed) return
      failed = true
      clearTimeout(adaptiveStartupTimer)
      adaptiveStartupTimer = undefined
      void destroyAdaptivePlayer()
      if (attemptAutoRecovery('Adaptive stream interrupted', resume || !paused.value)) return
      errorMessage.value = t('player.videoCouldNotPlay')
      waiting.value = false
      emit('error', errorMessage.value)
    }

    try {
      const player = createShakaPlayer(el)
      adaptivePlayer = player
      configureResilientPlayback(player, { live: props.live })
      player.addEventListener('error', (event) => {
        if (isCriticalShakaError(event)) failAdaptivePlayback()
      })
      adaptiveStartupTimer = setTimeout(() => {
        if (token === loadToken && waiting.value) failAdaptivePlayback()
      }, ADAPTIVE_START_TIMEOUT_MS)
      const manifestUrl = useHls.value && !props.live ? buildHlsUrl(props.streamUrl, { height: height.value || undefined, audioTrack }) : props.streamUrl
      await configureWidevinePlayer(player)
      await player.load(manifestUrl, isNative.value ? start : undefined)
      if (token !== loadToken || failed) return false
      clearTimeout(adaptiveStartupTimer)
      adaptiveStartupTimer = undefined
      if (resume) tryPlay()
    } catch (error) {
      if (token === loadToken && !failed) {
        console.warn('Adaptive playback failed to load', error)
        failAdaptivePlayback()
      }
      return false
    }
  } else if ((props.live && props.container === 'm3u8' && nativeHls) || (useHls.value && nativeHls)) {
    el.src = props.live ? props.streamUrl : buildHlsUrl(props.streamUrl, { height: height.value || undefined, audioTrack })
  } else if (props.live || props.standalone) {
    el.src = props.streamUrl
  } else {
    el.src = buildStreamUrl(props.streamUrl, { height: isNative.value ? undefined : height.value || undefined, start: isNative.value ? undefined : start, audioTrack, compat })
  }
  if (resume && !useShaka.value) tryPlay()
  return true
}

function isBuffered(el: HTMLVideoElement, time: number) {
  for (let i = 0; i < el.buffered.length; i++) {
    if (time >= el.buffered.start(i) && time <= el.buffered.end(i) - 0.3) return true
  }
  return false
}

let remoteChange = false

function seekTo(target: number, manual = false) {
  const el = video.value
  if (!el || (props.locked && !remoteChange)) return
  const max = duration.value > 0 ? Math.max(0, duration.value - 0.5) : target
  const time = clamp(target, 0, max)
  if (manual) {
    for (const segment of props.segments) {
      if (!AUTO_SKIP_SEGMENT_TYPES.includes(segment.type)) continue
      const start = segment.startMs / 1000
      const end = segment.endMs / 1000 - SEGMENT_END_GUARD_S
      const countdownStart = start <= AUTO_SKIP_LEAD_SECONDS ? 0 : start - AUTO_SKIP_LEAD_SECONDS
      if (time >= countdownStart && time < end) manualSkipPromptSegments.add(segmentKey(segment))
    }
  }
  const resume = !el.paused || ended.value
  ended.value = false

  if (isNative.value) {
    el.currentTime = time
    current.value = time
    return
  }

  const local = time - offset.value
  if (local >= 0 && isBuffered(el, local)) {
    el.currentTime = local
    current.value = local
    return
  }
  loadSource({ start: time, resume })
}

function skip(seconds: number) {
  seekTo(position.value + seconds, true)
  showControls()
}

function setQuality(next: number) {
  menuOpen.value = false
  if (next === height.value) return
  loadSource({ height: next, start: position.value, resume: !paused.value })
}

async function setAudioTrack(index: number) {
  if (selectedAudioTrackIndex.value === index) {
    menuOpen.value = false
    return
  }
  const previous = selectedAudioTrackIndex.value
  selectedAudioTrackIndex.value = index
  menuOpen.value = false
  if (!(await loadSource({ start: position.value, resume: !paused.value }))) {
    selectedAudioTrackIndex.value = previous
  }
}

function togglePlay() {
  const el = video.value
  if (!el || (props.locked && !remoteChange)) return
  if (ended.value) {
    seekTo(0)
    tryPlay()
    return
  }
  if (el.paused) tryPlay()
  else el.pause()
}

function pluginPlayback(command: { action: 'play' | 'pause' | 'toggle' | 'seek'; position?: number }) {
  if (props.locked) return
  if (command.action === 'seek') {
    if (!props.live && command.position !== undefined) seekTo(command.position, true)
  } else if (command.action === 'toggle' || (command.action === 'play' && paused.value) || (command.action === 'pause' && !paused.value)) {
    togglePlay()
  }
}

function setVolume(value: number) {
  const el = video.value
  if (!el) return
  el.volume = clamp(value, 0, 1)
  el.muted = el.volume === 0
}

function toggleMute() {
  const el = video.value
  if (!el) return
  if (el.muted || el.volume === 0) {
    el.muted = false
    if (el.volume === 0) el.volume = 0.5
  } else {
    el.muted = true
  }
}

function getRemoteControlsState() {
  return {
    volume: volume.value,
    muted: muted.value,
    audioTracks: audioTrackOptions.value.map((option) => ({ id: String(option.track.index), label: option.label })),
    audioTrackIndex: selectedAudioTrackIndex.value,
    subtitles: subtitleTracks.value.map((track) => ({ id: track.id, label: subtitleLabel(track) })),
    subtitleId: subtitleId.value,
    chapters: props.chapters.map((chapter) => ({ start: chapter.startMs / 1000, title: chapter.title })),
    segments: props.segments.map((segment) => ({ start: segment.startMs / 1000, end: segment.endMs / 1000, type: segment.type })),
    ...(trickplay.value ? { trickplay: { manifest: trickplay.value.manifest } } : {}),
  }
}

async function applyRemoteCommand(command: RemotePlaybackCommand): Promise<boolean> {
  if (!video.value || props.locked) return false
  if (command.action === 'play' || command.action === 'pause') {
    applyRemote({ playing: command.action === 'play', position: position.value })
    return true
  }
  if (command.action === 'seek') {
    applyRemote({ playing: !paused.value, position: command.position })
    return true
  }
  if (command.action === 'volume') {
    setVolume(command.volume)
    video.value.muted = command.muted
    return true
  }
  if (command.action === 'audio-track') {
    if (!audioTracks.value.some((track) => track.index === command.index)) return false
    await setAudioTrack(command.index)
    return selectedAudioTrackIndex.value === command.index
  }
  if (command.action === 'subtitle') {
    if (command.id && !subtitleTracks.value.some((track) => track.id === command.id)) return false
    await selectSubtitle(command.id)
    return subtitleId.value === command.id
  }
  if (command.action === 'skip') {
    if (!activeSegment.value) return false
    skipSegment(activeSegment.value)
    return true
  }
  return false
}

async function getRemoteTrickplayPreview(seconds: number): Promise<string | null> {
  const data = trickplay.value
  if (!data || !Number.isFinite(seconds) || seconds < 0) return null
  const frame = Math.min(data.manifest.count - 1, Math.floor(seconds * 1000 / data.manifest.intervalMs))
  const perSheet = data.manifest.columns * data.manifest.rows
  const sheet = Math.floor(frame / perSheet)
  const tile = frame % perSheet
  const sourceX = (tile % data.manifest.columns) * data.manifest.thumbWidth
  const sourceY = Math.floor(tile / data.manifest.columns) * data.manifest.thumbHeight
  try {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = data.sheetUrl(sheet)
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('Could not load trickplay sheet'))
    })
    const canvas = document.createElement('canvas')
    canvas.width = 176
    canvas.height = Math.round(176 * data.manifest.thumbHeight / data.manifest.thumbWidth)
    const context = canvas.getContext('2d')
    if (!context) return null
    context.drawImage(image, sourceX, sourceY, data.manifest.thumbWidth, data.manifest.thumbHeight, 0, 0, canvas.width, canvas.height)
    const preview = canvas.toDataURL('image/jpeg', 0.45)
    return preview.length <= 32_000 ? preview : null
  } catch {
    return null
  }
}

type FullscreenVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void }
type LockableOrientation = ScreenOrientation & { lock?: (type: string) => Promise<void> }

async function toggleFullscreen() {
  if (document.fullscreenElement) {
    await document.exitFullscreen().catch(() => { })
    return
  }
  if (root.value?.requestFullscreen) {
    await root.value.requestFullscreen().catch(() => { })
    void (screen.orientation as LockableOrientation | undefined)?.lock?.('landscape').catch(() => { })
  } else {
    // iOS Safari only supports fullscreen on the video element itself.
    ; (video.value as FullscreenVideo | undefined)?.webkitEnterFullscreen?.()
  }
}

async function togglePip() {
  const el = video.value
  if (!el) return
  let request: Promise<unknown>
  try {
    request = document.pictureInPictureElement ? document.exitPictureInPicture() : el.requestPictureInPicture()
  } catch {
    return
  }
  await catchError(request)
}

function onEnterPip() {
  isPip.value = true
}

function onLeavePip() {
  isPip.value = false
}

function onFullscreenChange() {
  isFullscreen.value = document.fullscreenElement === root.value
  if (!isFullscreen.value) screen.orientation?.unlock?.()
}

function updateBuffered() {
  const el = video.value
  if (!el) return
  let end = el.currentTime
  for (let i = 0; i < el.buffered.length; i++) {
    if (el.currentTime >= el.buffered.start(i) - 0.5 && el.currentTime <= el.buffered.end(i) + 0.5) {
      end = el.buffered.end(i)
    }
  }
  bufferedEnd.value = (isNative.value ? 0 : offset.value) + end
}

function sync() {
  const el = video.value
  if (!el) return
  current.value = el.currentTime
  updateBuffered()
}

function loop() {
  sync()
  frame = requestAnimationFrame(loop)
}

function startLoop() {
  if (!frame) frame = requestAnimationFrame(loop)
}

function stopLoop() {
  cancelAnimationFrame(frame)
  frame = 0
}

function emitControl(action: 'play' | 'pause' | 'seek') {
  const now = performance.now()
  if (remotePlaybackTarget !== null && now < remotePlaybackUntil) {
    const matchesRemoteState = remotePlaybackTarget === (action === 'play')
    remotePlaybackTarget = null
    if (matchesRemoteState) return
  }
  if (action === 'seek' && remoteSeekTarget !== null && now < remoteSeekUntil) {
    const matchesRemotePosition = Math.abs(position.value - remoteSeekTarget) < 1
    remoteSeekTarget = null
    if (matchesRemotePosition) return
  }
  emit('control', { action, playing: !paused.value, position: position.value })
}

function onSeeked() {
  sync()
  emit('position', position.value)
  emitControl('seek')
}

function onTimeUpdate() {
  sync()
  if (Math.abs(position.value - lastProgressPosition) >= 0.25) {
    lastProgressPosition = position.value
    recoveryAttempt = 0
    clearTimeout(stallRecoveryTimer)
    stallRecoveryTimer = undefined
  }
  viewing.sample(props.analyticsTarget, position.value, Boolean(video.value && !video.value.paused && !video.value.seeking && !waiting.value))
  emit('position', position.value)
}

function getState() {
  return { playing: !paused.value && !ended.value, position: position.value }
}

/** Moves this player to where the host is. Small drifts are left alone so playback doesn't stutter. */
function applyRemote(state: { playing: boolean; position: number }) {
  const el = video.value
  if (!el) return
  remoteChange = true
  try {
    const target = duration.value > 0 ? Math.min(state.position, Math.max(0, duration.value - 0.5)) : state.position
    const drift = target - position.value
    const absoluteDrift = Math.abs(drift)
    if (isNative.value) {
      if (absoluteDrift > REMOTE_DRIFT_S) {
        remoteSeekTarget = target
        remoteSeekUntil = performance.now() + 10_000
        seekTo(target)
      }
    } else if (!waiting.value && absoluteDrift >= REMOTE_DRIFT_SEEK_S) {
      const local = target - offset.value
      const canSeek = local >= 0 && isBuffered(el, local)
      const shouldReload = absoluteDrift >= REMOTE_DRIFT_RELOAD_S && Date.now() - lastRemoteReload > REMOTE_RELOAD_COOLDOWN_MS
      if (canSeek || shouldReload) {
        if (!canSeek) lastRemoteReload = Date.now()
        remoteSeekTarget = target
        remoteSeekUntil = performance.now() + 10_000
        seekTo(target)
      } else {
        el.playbackRate = Math.max(0.97, Math.min(1.03, 1 + drift * 0.03))
      }
    } else if (!waiting.value && absoluteDrift >= REMOTE_DRIFT_IGNORE_S) {
      el.playbackRate = Math.max(0.97, Math.min(1.03, 1 + drift * 0.03))
    } else {
      el.playbackRate = 1
    }
    if (waiting.value) return
    if (state.playing && el.paused) {
      remotePlaybackTarget = true
      remotePlaybackUntil = performance.now() + 10_000
      tryPlay()
    } else if (!state.playing && !el.paused) {
      remotePlaybackTarget = false
      remotePlaybackUntil = performance.now() + 10_000
      el.pause()
    }
    if (!state.playing) el.playbackRate = 1
  } finally {
    remoteChange = false
  }
}

defineExpose({ getState, applyRemote, getRemoteControlsState, applyRemoteCommand, getRemoteTrickplayPreview })

function onPlay() {
  webhookPlayback.play(props.analyticsTarget, position.value)
  paused.value = false
  ended.value = false
  startLoop()
  scheduleHide()
  progressTimer ??= setInterval(reportProgress, PROGRESS_INTERVAL_MS)
  emitControl('play')
}

function stopProgressTimer() {
  clearInterval(progressTimer)
  progressTimer = undefined
}

function reportProgress() {
  const total = duration.value
  if (total <= 0) return
  emit('progress', ended.value ? total : isNative.value ? current.value : offset.value + current.value, total)
}

function onPause() {
  webhookPlayback.pause(position.value)
  viewing.sample(props.analyticsTarget, position.value, false)
  paused.value = true
  stopLoop()
  sync()
  showControls()
  stopProgressTimer()
  reportProgress()
  emitControl('pause')
}

const NEXT_COUNTDOWN_SECONDS = 15
const nextCountdown = computed(() => {
  if (!props.nextLabel || duration.value <= 0) return null
  if (ended.value) return 0
  const remaining = duration.value - position.value
  return position.value > 0 && remaining <= NEXT_COUNTDOWN_SECONDS ? Math.max(0, Math.ceil(remaining)) : null
})

function onEnded() {
  webhookPlayback.stop(position.value)
  viewing.finish()
  ended.value = true
  paused.value = true
  stopLoop()
  sync()
  stopProgressTimer()
  reportProgress()
  emitControl('pause')
  if (props.nextLabel && props.autoPlayNextEpisode) emit('next')
  else if (!props.nextLabel) emit('back')
}

function onLoadedMetadata() {
  const el = video.value
  if (!el) return
  nativeDuration.value = el.duration
  if (nativeStart > 0 && isNative.value) {
    el.currentTime = nativeStart
    nativeStart = 0
  }
}

function onVolumeChange() {
  const el = video.value
  if (!el) return
  volume.value = el.volume
  muted.value = el.muted
  try {
    localStorage.setItem(VOLUME_KEY, JSON.stringify({ volume: el.volume, muted: el.muted }))
  } catch {
    // Storage can be unavailable (private mode); volume just won't persist.
  }
}

function onVideoWaiting() {
  waiting.value = true
  viewing.sample(props.analyticsTarget, position.value, false)
  if (!paused.value && !ended.value && !errorMessage.value) {
    scheduleStallRecovery()
  }
}

function onVideoError() {
  const el = video.value
  if (!el || (!el.getAttribute('src') && !adaptivePlayer)) return
  clearTimeout(adaptiveStartupTimer)
  adaptiveStartupTimer = undefined
  if (attemptAutoRecovery('Stream stopped unexpectedly', !paused.value)) return
  errorMessage.value = mode.value === 'DirectPlay' ? t('player.videoCouldNotPlay') : t('player.streamStoppedUnexpectedly')
  waiting.value = false
  emit('error', errorMessage.value)
}

function onPlaybackReady() {
  clearTimeout(adaptiveStartupTimer)
  adaptiveStartupTimer = undefined
  clearTimeout(stallRecoveryTimer)
  stallRecoveryTimer = undefined
  const wasWaiting = waiting.value
  waiting.value = false
  if (wasWaiting) emit('ready')
}

function retry() {
  recoveryAttempt = 0
  clearRecoveryTimers()
  loadSource({ start: position.value, resume: true })
}

function showControls() {
  controlsVisible.value = true
  scheduleHide()
}

function scheduleHide() {
  clearTimeout(hideTimer)
  if (paused.value || menuOpen.value || scrubbing.value) return
  const delay = isTvMode.value && !props.mini ? TV_HIDE_DELAY_MS : HIDE_DELAY_MS
  hideTimer = setTimeout(() => {
    controlsVisible.value = false
    if (isTvMode.value && !props.mini && document.activeElement instanceof HTMLElement && root.value?.contains(document.activeElement)) {
      document.activeElement.blur()
    }
  }, delay)
}

function onPlayerFocusIn() {
  if (!isTvMode.value || props.mini) return
  controlsVisible.value = true
  scheduleHide()
}

function onPlayerFocusOut(event: FocusEvent) {
  if (!isTvMode.value || props.mini) return
  if (event.relatedTarget instanceof Node && root.value?.contains(event.relatedTarget)) return
  scheduleHide()
}

function onPointerDown(event: PointerEvent) {
  lastPointerType = event.pointerType
}

function onPointerMove(event: PointerEvent) {
  if (event.pointerType === 'mouse') showControls()
}

function onPointerLeave(event: PointerEvent) {
  if (event.pointerType === 'mouse' && !paused.value && !menuOpen.value) controlsVisible.value = false
}

function releaseFocus(event: PointerEvent) {
  ; (event.target as HTMLElement).closest('button')?.blur()
}

function onSurfaceClick() {
  if (menuOpen.value) {
    menuOpen.value = false
    return
  }
  if (lastPointerType === 'touch' && !controlsVisible.value) {
    showControls()
    return
  }
  togglePlay()
  showControls()
}

function timeFromPointer(event: PointerEvent) {
  const rect = bar.value!.getBoundingClientRect()
  return clamp((event.clientX - rect.left) / rect.width, 0, 1) * duration.value
}

function onBarDown(event: PointerEvent) {
  if (duration.value <= 0) return
  bar.value!.setPointerCapture(event.pointerId)
  scrubbing.value = true
  scrubTime.value = timeFromPointer(event)
  hoverTime.value = scrubTime.value
}

function onBarMove(event: PointerEvent) {
  if (duration.value <= 0) return
  const time = timeFromPointer(event)
  hoverTime.value = time
  warmTrickplay(time)
  if (scrubbing.value) scrubTime.value = time
}

function onBarUp(event: PointerEvent) {
  if (!scrubbing.value) return
  scrubbing.value = false
  seekTo(timeFromPointer(event), true)
  if (event.pointerType !== 'mouse') hoverTime.value = null
  scheduleHide()
}

function onBarCancel() {
  scrubbing.value = false
  hoverTime.value = null
}

function onBarLeave() {
  if (!scrubbing.value) hoverTime.value = null
}

function onTvKeydown(event: KeyboardEvent) {
  if (!isTvMode.value || props.mini) return
  if (!controlsShown.value) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(event.key)) {
      event.preventDefault()
      event.stopPropagation()
      showControls()
      focusPlayButton()
    }
    return
  }
  scheduleHide()
}

function onKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented) return
  const target = event.target as HTMLElement | null
  if (isTvMode.value && !props.mini && !controlsShown.value) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(event.key)) {
      event.preventDefault()
      showControls()
      focusPlayButton()
      return
    }
  }
  if (isTvMode.value && !props.mini && target?.matches('input[type="range"]') && isTvAdjustmentMode(target) && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
    const delta = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -0.05 : 0.05
    setVolume(volume.value + delta)
    event.preventDefault()
    showControls()
    return
  }
  if (isTvMode.value && !props.mini && target?.getAttribute('role') === 'slider' && isTvAdjustmentMode(target) && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault()
    const delta = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -SKIP_SECONDS : SKIP_SECONDS
    seekTo(position.value + delta, true)
    showControls()
    return
  }
  if (isTvMode.value && !props.mini && root.value?.contains(target) && event.key.startsWith('Arrow')) return
  if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return
  if (target?.tagName === 'BUTTON' && (event.key === ' ' || event.key === 'Enter')) return
  if (event.ctrlKey || event.metaKey || event.altKey) return

  const el = video.value
  if (!el) return
  let handled = true

  switch (event.key) {
    case ' ':
    case 'k':
      togglePlay()
      break
    case 'ArrowLeft':
    case 'j':
      skip(-SKIP_SECONDS)
      break
    case 'ArrowRight':
    case 'l':
      skip(SKIP_SECONDS)
      break
    case 'ArrowUp':
      setVolume(el.volume + 0.05)
      break
    case 'ArrowDown':
      setVolume(el.volume - 0.05)
      break
    case 'm':
      toggleMute()
      break
    case 'f':
      void toggleFullscreen()
      break
    case 'p':
      if (pipSupported) void togglePip()
      break
    case 'Home':
      seekTo(0, true)
      break
    case 'Escape':
      if (menuOpen.value) menuOpen.value = false
      else handled = false
      break
    default:
      if (/^[0-9]$/.test(event.key)) seekTo((Number(event.key) / 10) * duration.value, true)
      else handled = false
  }

  if (handled) {
    event.preventDefault()
    showControls()
  }
}

watch(menuOpen, () => {
  if (menuOpen.value) clearTimeout(hideTimer)
  else scheduleHide()
})

watch(
  () => props.streamUrl,
  () => {
    viewing.finish()
    recoveryAttempt = 0
    lastProgressPosition = 0
    clearRecoveryTimers()
    height.value = 0
    loadSource({ start: 0, resume: props.autoplay })
    void loadSubtitleTracks()
    void loadTrickplay()
  },
)

onMounted(() => {
  if (isTvMode.value && !props.mini && root.value?.closest('[aria-modal="true"], [data-tv-player]')) focusPlayButton()
  try {
    const saved = JSON.parse(localStorage.getItem(VOLUME_KEY) ?? 'null') as { volume: number; muted: boolean } | null
    if (saved && video.value) {
      video.value.volume = clamp(saved.volume, 0, 1)
      video.value.muted = saved.muted
    }
  } catch {
    // Ignore corrupt saved settings.
  }
  volume.value = video.value?.volume ?? 1
  muted.value = video.value?.muted ?? false

  window.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFullscreenChange)
  suppressInitialSkipCountdown(props.startAt)
  loadSource({ start: props.startAt, resume: props.autoplay })
  void loadSubtitleTracks()
  void loadTrickplay()
})

onBeforeUnmount(() => {
  webhookPlayback.stop(position.value)
  viewing.finish()
  clearTimeout(hideTimer)
  clearTimeout(adaptiveStartupTimer)
  clearRecoveryTimers()
  resetSegmentPreload()
  stopProgressTimer()
  if (!ended.value && !waiting.value) reportProgress()
  stopLoop()
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  if (document.fullscreenElement === root.value) void document.exitFullscreen().catch(() => { })
  if (document.pictureInPictureElement === video.value) void document.exitPictureInPicture().catch(() => { })
  void destroyAdaptivePlayer()
  // Dropping the source closes the connection so flixer-streamer stops ffmpeg.
  video.value?.removeAttribute('src')
  video.value?.load()
})
</script>

<template>
  <div ref="root" data-haptic class="relative size-full select-none overflow-hidden bg-black font-sans text-flixer-text"
    :class="{ 'cursor-none': !controlsShown && !(partyState.chatOpen.value && inVideoParty) }"
    @keydown.capture="onTvKeydown" @focusin="onPlayerFocusIn" @focusout="onPlayerFocusOut" @pointerdown="onPointerDown"
    @pointermove="onPointerMove" @pointerleave="onPointerLeave">
    <div class="absolute inset-0 flex items-center justify-center">
      <div class="relative size-full overflow-hidden" :style="cropFrameStyle">
        <video ref="video" class="size-full bg-black object-contain" :class="{ invisible: hideInitialVideo }"
          :style="cropVideoStyle" preload="auto" playsinline @click="onSurfaceClick" @dblclick="toggleFullscreen"
          @play="onPlay" @pause="onPause" @seeking="resetCrop(); viewing.sample(analyticsTarget, position, false)"
          @seeked="onSeeked" @ended="onEnded"
          @waiting="onVideoWaiting" @playing="onPlaybackReady"
          @canplay="onPlaybackReady" @timeupdate="onTimeUpdate" @progress="updateBuffered"
          @loadeddata="hasVideoFrame = true" @loadedmetadata="onLoadedMetadata" @volumechange="onVolumeChange"
          @enterpictureinpicture="onEnterPip" @leavepictureinpicture="onLeavePip" @error="onVideoError" />
      </div>
    </div>

    <div v-if="subtitleText"
      class="pointer-events-none absolute inset-x-0 flex justify-center px-4 transition-all duration-300"
      :class="controlsShown ? 'bottom-24' : 'bottom-8'" aria-live="off">
      <p
        class="theme-dark max-w-3xl whitespace-pre-line rounded bg-black/65 px-3 py-1 text-center text-base font-medium leading-snug text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.9)] sm:text-xl">
        {{ subtitleText }}</p>
    </div>

    <!-- Centre status: buffering, error, or the big play/replay button -->
    <div class="pointer-events-none absolute inset-0 grid place-items-center">
      <div v-if="waiting && !errorMessage"
        class="size-14 animate-spin rounded-full border-4 border-white/20 border-t-flixer-accent" role="status"
        :aria-label="t('player.buffering')"></div>

      <div v-else-if="errorMessage" class="pointer-events-auto max-w-sm px-6 text-center" role="alert">
        <p class="text-sm text-red-300">{{ errorMessage }}</p>
        <Button type="button"
          class="mt-4 h-auto rounded border-0 bg-flixer-primary px-5 py-2 text-sm font-semibold text-white transition hover:bg-flixer-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent"
          @click="retry">{{ t('player.tryAgain') }}</Button>
      </div>

      <Button v-else-if="showCenterPlay" type="button"
        class="pointer-events-auto grid size-20 place-items-center rounded border-0 bg-flixer-primary/90 p-0 text-white shadow-2xl shadow-black/60 transition hover:scale-105 hover:bg-flixer-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent"
        :aria-label="ended ? t('player.replay') : t('player.play')" @click="togglePlay">
        <Icon v-if="ended" icon="lucide:rotate-ccw" class="size-9" aria-hidden="true" />
        <Icon v-else icon="lucide:play" class="ml-1 size-9" aria-hidden="true" />
      </Button>
    </div>

    <!-- Corner player controls -->
    <div v-if="mini"
      class="absolute inset-0 flex flex-col justify-between bg-black/0 opacity-0 transition-opacity focus-within:bg-black/40 focus-within:opacity-100 hover:bg-black/40 hover:opacity-100"
      @click.self="togglePlay">
      <div class="flex justify-end gap-1 p-1">
        <Button type="button"
          class="grid size-8 place-items-center rounded border-0 bg-transparent p-0 text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :aria-label="t('player.expand')" @click="emit('toggle-mini')">
          <Icon icon="lucide:maximize" class="size-5" aria-hidden="true" />
        </Button>
        <Button type="button"
          class="grid size-8 place-items-center rounded border-0 bg-transparent p-0 text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :aria-label="t('player.closePlayer')" @click="emit('back')">
          <Icon icon="lucide:x" class="size-5" aria-hidden="true" />
        </Button>
      </div>
      <div class="flex justify-center p-2">
        <Button type="button"
          class="grid size-10 place-items-center rounded-full border-0 bg-black/60 p-0 text-white hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :aria-label="paused ? t('player.play') : t('player.pause')" @click="togglePlay">
          <Icon v-if="paused" icon="lucide:play" class="ml-0.5 size-5" aria-hidden="true" />
          <Icon v-else icon="lucide:pause" class="size-5" aria-hidden="true" />
        </Button>
      </div>
    </div>

    <!-- Top bar -->
    <div
      class="absolute inset-x-0 top-0 flex items-center gap-3 bg-gradient-to-b from-black/80 to-transparent px-4 pb-10 pt-4 transition-opacity duration-300 sm:px-6"
      :class="controlsShown ? 'opacity-100' : 'pointer-events-none opacity-0'" @pointerup="releaseFocus">
      <Button v-if="showBack" type="button"
        class="grid size-10 place-items-center rounded border-0 bg-transparent p-0 text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-flixer-accent"
        :aria-label="allowMini ? t('player.miniPlayer') : t('player.back')"
        :title="allowMini ? t('player.miniPlayer') : undefined" @click="allowMini ? emit('toggle-mini') : emit('back')">
        <Icon icon="lucide:arrow-left" class="size-6" aria-hidden="true" />
      </Button>
      <h2 v-if="title" class="truncate text-base font-semibold tracking-tight sm:text-lg">{{ title }}</h2>
      <Button v-if="showQueue && !mini && !live && !standalone" type="button"
        class="ml-auto grid size-10 shrink-0 place-items-center rounded border-0 bg-transparent p-0 text-white/90 hover:bg-white/15"
        :aria-label="t('userMedia.queue')" :title="t('userMedia.queue')" :aria-expanded="queueOpen"
        @click="emit('toggle-queue')">
        <Icon icon="lucide:list-video" class="size-6" aria-hidden="true" />
      </Button>
      <Button v-if="cropAllowed" type="button"
        class="grid size-9 shrink-0 place-items-center rounded border-0 p-0 transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-40"
        :class="[
          showQueue && !mini && !live && !standalone ? '' : 'ml-auto',
          cropEnabled && !cropUnavailable ? 'bg-white/15 text-flixer-accent' : 'bg-transparent text-white/90 hover:text-white',
        ]"
        :disabled="cropUnavailable" :aria-pressed="cropEnabled"
        :aria-label="cropUnavailable ? t('player.cropUnavailable') : `${t('player.cropBars')}: ${cropEnabled ? t('player.cropOn') : t('player.cropOff')}`"
        :title="cropUnavailable ? t('player.cropUnavailable') : `${t('player.cropBars')}: ${cropEnabled ? t('player.cropOn') : t('player.cropOff')}`"
        @click="cropEnabled = !cropEnabled">
        <Icon icon="lucide:crop" class="size-5" aria-hidden="true" />
      </Button>
    </div>

    <!-- Settings menu -->
    <Button v-if="nextCountdown !== null && !mini" type="button"
      class="absolute bottom-28 right-4 z-10 h-auto max-w-[70%] flex-col items-start rounded border border-white/40 bg-black/70 px-5 py-2.5 text-left text-sm font-semibold text-white shadow-lg shadow-black/50 backdrop-blur transition hover:bg-white hover:text-black focus-visible:outline-2 focus-visible:outline-flixer-accent sm:right-8"
      :class="skipButtonSegment ? 'bottom-44' : ''" @click="emit('next')">
      <span class="block text-xs font-normal opacity-80">{{ t('player.nextEpisodeIn', { seconds: nextCountdown })
        }}</span>
      <span class="block truncate">{{ nextLabel }}</span>
    </Button>
    <Button v-if="skipButtonSegment && !mini" type="button" :class="playerActionButton"
      class="absolute bottom-28 right-4 z-10 flex items-center gap-4 sm:right-8"
      @click="skipSegment(skipButtonSegment)">
      <span>{{ t(`player.skip.${skipButtonSegment.type}`) }}</span>
      <span v-if="autoSkipCountdown !== null" class="text-base font-bold tabular-nums"
        :aria-label="t('player.skipCountdown', { seconds: autoSkipCountdown })" aria-live="off">{{ autoSkipCountdown
        }}</span>
    </Button>

    <div v-if="partyState.chatOpen.value && inVideoParty && !mini"
      class="absolute bottom-24 right-3 top-16 z-20 w-80 max-w-[calc(100%-1.5rem)] overflow-hidden rounded border border-flixer-border bg-flixer-surface/95 text-flixer-text shadow-2xl shadow-black/60 backdrop-blur sm:right-6">
      <PartyChat @close="partyState.setChatOpen(false)" />
    </div>

    <div v-if="partyMenuOpen && inVideoParty && controlsShown"
      class="absolute bottom-20 right-3 z-20 max-h-[70%] w-64 overflow-y-auto rounded border border-flixer-border bg-flixer-surface/95 p-2 shadow-2xl shadow-black/60 backdrop-blur sm:right-6"
      role="dialog">
      <PartyPanel @left="partyMenuOpen = false" />
    </div>

    <div v-if="menuOpen && controlsShown && !live && !standalone"
      class="absolute bottom-20 right-3 z-20 max-h-[70%] w-64 overflow-y-auto rounded border border-flixer-border bg-flixer-surface/95 p-2 shadow-2xl shadow-black/60 backdrop-blur sm:right-6"
      role="menu" :aria-label="t('player.playbackSettings')">
      <template v-if="audioTrackOptions.length > 1">
        <p class="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-flixer-muted">{{ t('player.audio')
          }}</p>
        <Button v-for="option in audioTrackOptions" :key="option.track.index" type="button" role="menuitemradio"
          :aria-checked="selectedAudioTrackIndex === option.track.index"
          class="flex h-auto w-full items-center justify-between gap-3 rounded border-0 bg-transparent px-3 py-2 text-left text-sm font-normal transition hover:bg-white/10"
          :class="selectedAudioTrackIndex === option.track.index ? 'text-flixer-accent' : 'text-flixer-text'"
          @click="setAudioTrack(option.track.index)">
          <span class="truncate">{{ option.label }}</span>
          <Icon v-if="selectedAudioTrackIndex === option.track.index" icon="lucide:check" class="size-4 shrink-0"
            aria-hidden="true" />
        </Button>
        <div class="my-2 border-t border-flixer-border"></div>
      </template>
      <p class="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-flixer-muted">{{ t('player.subtitles')
        }}
      </p>
      <p v-if="subtitleTracks.length === 0" class="px-3 pb-2 text-sm text-flixer-muted">{{ t('player.subtitlesNone') }}
      </p>
      <template v-else>
        <Button type="button" role="menuitemradio" :aria-checked="subtitleId === ''"
          class="flex h-auto w-full items-center justify-between rounded border-0 bg-transparent px-3 py-2 text-left text-sm font-normal transition hover:bg-white/10"
          :class="subtitleId === '' ? 'text-flixer-accent' : 'text-flixer-text'" @click="selectSubtitle('')">
          <span>{{ t('player.subtitlesOff') }}</span>
          <Icon v-if="subtitleId === ''" icon="lucide:check" class="size-4" aria-hidden="true" />
        </Button>
        <Button v-for="track in subtitleTracks" :key="track.id" type="button" role="menuitemradio"
          :aria-checked="subtitleId === track.id"
          class="flex h-auto w-full items-center justify-between rounded border-0 bg-transparent px-3 py-2 text-left text-sm font-normal transition hover:bg-white/10"
          :class="subtitleId === track.id ? 'text-flixer-accent' : 'text-flixer-text'"
          @click="selectSubtitle(track.id)">
          <span class="truncate">{{ subtitleLabel(track) }}</span>
          <Icon v-if="subtitleId === track.id" icon="lucide:check" class="size-4 shrink-0" aria-hidden="true" />
        </Button>
        <div class="my-2 border-t border-flixer-border"></div>
      </template>
      <div v-if="subtitleTracks.length === 0" class="my-2 border-t border-flixer-border"></div>
      <Button v-if="segments.length > 0" type="button" role="menuitemcheckbox" :aria-checked="autoSkip"
        class="flex h-auto w-full items-center justify-between rounded border-0 bg-transparent px-3 py-2 text-left text-sm font-normal transition hover:bg-white/10"
        :class="autoSkip ? 'text-flixer-accent' : 'text-flixer-text'" @click="setAutoSkip(!autoSkip)">
        <span>{{ t('player.autoSkip') }}</span>
        <Icon v-if="autoSkip" icon="lucide:check" class="size-4" aria-hidden="true" />
      </Button>
      <div v-if="segments.length > 0" class="my-2 border-t border-flixer-border"></div>
      <p class="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-flixer-muted">{{ t('player.quality')
        }}</p>
      <Button type="button" role="menuitemradio" :aria-checked="height === 0"
        class="flex h-auto w-full items-center justify-between rounded border-0 bg-transparent px-3 py-2 text-left text-sm font-normal transition hover:bg-white/10"
        :class="height === 0 ? 'text-flixer-accent' : 'text-flixer-text'" @click="setQuality(0)">
        <span>{{ t('player.originalQuality', { height: info.source.height }) }}</span>
        <Icon v-if="height === 0" icon="lucide:check" class="size-4" aria-hidden="true" />
      </Button>
      <Button v-for="option in qualityOptions" :key="option" type="button" role="menuitemradio"
        :aria-checked="height === option"
        class="flex h-auto w-full items-center justify-between rounded border-0 bg-transparent px-3 py-2 text-left text-sm font-normal transition hover:bg-white/10"
        :class="height === option ? 'text-flixer-accent' : 'text-flixer-text'" @click="setQuality(option)">
        <span>{{ option }}p</span>
        <Icon v-if="height === option" icon="lucide:check" class="size-4" aria-hidden="true" />
      </Button>

      <dl class="mt-2 space-y-1 border-t border-flixer-border px-3 pb-2 pt-3 text-xs text-flixer-muted">
        <div class="flex justify-between gap-3">
          <dt>{{ t('player.playback') }}</dt>
          <dd class="text-right text-flixer-text">{{ t(METHOD_LABELS[mode]) }}</dd>
        </div>
        <div class="flex justify-between gap-3">
          <dt>{{ t('player.source') }}</dt>
          <dd class="text-right text-flixer-text">{{ info.source.videoCodec }} {{ info.source.width }}×{{
            info.source.height
            }}</dd>
        </div>
      </dl>
    </div>

    <!-- Bottom controls -->
    <div
      class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-3 pb-3 pt-16 transition-opacity duration-300 sm:px-6 sm:pb-4"
      :class="controlsShown ? 'opacity-100' : 'pointer-events-none opacity-0'" @pointerup="releaseFocus">
      <PluginSlotHost v-if="!mini" location="player.controls"
        :context="{ itemId: analyticsTarget?.kind === 'video' ? analyticsTarget.itemId : null, title: title ?? '', live }"
        @playback="pluginPlayback" />
      <div v-if="!live" ref="bar" tabindex="0"
        class="group/seek relative flex h-6 cursor-pointer touch-none items-center" role="slider"
        aria-orientation="horizontal" :aria-label="t('player.seek')" :aria-valuemin="0"
        :aria-valuemax="Math.floor(duration)" :aria-valuenow="Math.floor(position)"
        :aria-valuetext="t('player.seekValue', { current: format(position), duration: format(duration) })"
        @pointerdown="onBarDown" @pointermove="onBarMove" @pointerup="onBarUp" @pointercancel="onBarCancel"
        @pointerleave="onBarLeave">
        <div class="relative h-1 w-full rounded bg-white/20 transition-[height] group-hover/seek:h-1.5"
          :class="{ 'h-1.5': scrubbing }">
          <div class="absolute inset-y-0 left-0 rounded bg-white/30" :style="{ width: `${percent(bufferedEnd)}%` }">
          </div>
          <div v-for="segment in segments" :key="segmentKey(segment)" class="absolute inset-y-0 bg-white/40"
            :style="{ left: `${percent(segment.startMs / 1000)}%`, width: `${percent(segment.endMs / 1000) - percent(segment.startMs / 1000)}%` }">
          </div>
          <div class="absolute inset-y-0 left-0 rounded bg-flixer-accent" :style="{ width: `${percent(position)}%` }">
          </div>
          <div v-for="tick in chapterTicks" :key="tick" class="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-black/70"
            :style="{ left: `${tick}%` }"></div>
          <div
            class="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-md shadow-black/50 transition-opacity group-hover/seek:opacity-100"
            :class="scrubbing ? 'opacity-100' : 'opacity-0'" :style="{ left: `${percent(position)}%` }"></div>
        </div>

        <div v-if="hoverTime !== null"
          class="pointer-events-none absolute bottom-full mb-1 flex -translate-x-1/2 flex-col items-center gap-1"
          :style="{ left: `clamp(${hoverThumb ? THUMB_WIDTH / 2 : 28}px, ${hoverPercent}%, calc(100% - ${hoverThumb ? THUMB_WIDTH / 2 : 28}px))` }">
          <div v-if="hoverThumb"
            class="overflow-hidden rounded border border-flixer-border bg-black shadow-lg shadow-black/60"
            :style="hoverThumb"></div>
          <div v-if="hoverChapter" class="max-w-48 truncate rounded bg-black/70 px-2 py-0.5 text-xs text-white/90">{{
            hoverChapter }}</div>
          <div class="rounded border border-flixer-border bg-flixer-surface px-2 py-1 text-xs font-medium tabular-nums">
            {{
              format(hoverTime) }}</div>
        </div>
      </div>

      <div class="mt-1 flex items-center gap-1 sm:gap-2">
        <Button ref="playButton" type="button"
          class="grid size-10 place-items-center rounded border-0 bg-transparent p-0 text-white transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :aria-label="paused ? t('player.play') : t('player.pause')" @click="togglePlay">
          <Icon v-if="paused" icon="lucide:play" class="size-6" aria-hidden="true" />
          <Icon v-else icon="lucide:pause" class="size-6" aria-hidden="true" />
        </Button>

        <Button v-if="!live" type="button"
          class="grid size-10 place-items-center rounded border-0 bg-transparent p-0 text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :aria-label="t('player.rewindSeconds', { seconds: SKIP_SECONDS })" @click="skip(-SKIP_SECONDS)">
          <Icon icon="lucide:rewind" class="size-6" aria-hidden="true" />
        </Button>
        <Button v-if="!live" type="button"
          class="grid size-10 place-items-center rounded border-0 bg-transparent p-0 text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :aria-label="t('player.skipForwardSeconds', { seconds: SKIP_SECONDS })" @click="skip(SKIP_SECONDS)">
          <Icon icon="lucide:fast-forward" class="size-6" aria-hidden="true" />
        </Button>

        <div class="group/vol flex items-center">
          <Button type="button"
            class="grid size-10 place-items-center rounded border-0 bg-transparent p-0 text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-flixer-accent"
            :aria-label="muted || volume === 0 ? t('player.unmute') : t('player.mute')" @click="toggleMute">
            <Icon :icon="muted || volume === 0 ? 'lucide:volume-x' : 'lucide:volume-2'" class="size-6"
              aria-hidden="true" />
          </Button>
          <input v-if="isTvMode" type="range" min="0" max="1" step="0.01" :aria-label="t('player.volume')"
            class="h-1 w-20 cursor-pointer accent-flixer-accent opacity-100"
            :value="muted ? 0 : volume" @input="(e) => setVolume(Number((e.target as HTMLInputElement).value))" />
          <Slider v-else :min="0" :max="1" :step="0.01" :value="muted ? 0 : volume"
            class="min-w-0 w-0 opacity-0 transition-all duration-200 group-focus-within/vol:w-20 group-focus-within/vol:opacity-100 group-hover/vol:w-20 group-hover/vol:opacity-100"
            @value-change="value => typeof value === 'number' && setVolume(value)">
            <SliderControl class="h-1 cursor-pointer">
              <SliderTrack class="h-1 rounded-full bg-[#efefef]">
                <SliderIndicator class="bg-flixer-accent" />
                <SliderThumb :aria-label="t('player.volume')" class="size-4 rounded-full border-0 bg-flixer-accent" />
              </SliderTrack>
            </SliderControl>
          </Slider>
        </div>

        <span v-if="!live" class="ml-2 text-sm tabular-nums text-white/90">{{ format(position) }} / {{ format(duration)
          }}</span>

        <span class="flex-1"></span>

        <span v-if="mode !== 'DirectPlay'"
          class="hidden rounded border border-white/20 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-flixer-muted sm:inline">
          {{ mode === 'Transcode' ? `${height}p` : t('player.remux') }}
        </span>

        <Button v-if="inVideoParty" type="button"
          class="relative grid size-10 place-items-center rounded border-0 bg-transparent p-0 text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :class="{ 'text-flixer-accent': partyState.chatOpen.value }" :aria-label="t('party.chat')"
          :title="t('party.chat')" :aria-pressed="partyState.chatOpen.value" @click="toggleChat">
          <Icon icon="lucide:message-circle" class="size-6" aria-hidden="true" />
          <span v-if="partyState.unread.value > 0"
            class="absolute right-1 top-1 rounded-full bg-flixer-accent px-1 text-[9px] font-bold leading-4 text-black">{{
              partyState.unread.value > 9 ? '9+' : partyState.unread.value }}</span>
        </Button>

        <Button v-if="inVideoParty" type="button"
          class="relative grid size-10 place-items-center rounded border-0 bg-transparent p-0 text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :class="{ 'text-flixer-accent': partyMenuOpen }" :aria-label="t('party.title')" :title="t('party.title')"
          :aria-expanded="partyMenuOpen" @click="togglePartyMenu">
          <Icon icon="lucide:users-round" class="size-6" aria-hidden="true" />
          <span
            class="absolute right-1 top-1 rounded-full bg-flixer-accent px-1 text-[9px] font-bold leading-4 text-black">{{
              partyState.party.value?.members.length }}</span>
        </Button>

        <Button v-if="!live && !standalone" type="button"
          class="grid size-10 place-items-center rounded border-0 bg-transparent p-0 text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :class="{ 'text-flixer-accent': menuOpen }" :aria-label="t('player.playbackSettings')" aria-haspopup="menu"
          :aria-expanded="menuOpen" @click="toggleSettingsMenu">
          <Icon icon="lucide:settings" class="size-6" aria-hidden="true" />
        </Button>

        <Button v-if="pipSupported" type="button"
          class="grid size-10 place-items-center rounded border-0 bg-transparent p-0 text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :class="{ 'text-flixer-accent': isPip }" :aria-label="isPip ? t('player.exitPip') : t('player.pip')"
          :title="t('player.pip') + ' (p)'" @click="togglePip">
          <Icon icon="lucide:picture-in-picture-2" class="size-6" aria-hidden="true" />
        </Button>

        <Button v-if="live && !mini" type="button"
          class="grid size-10 place-items-center rounded border-0 bg-transparent p-0 text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :class="{ 'text-flixer-accent': liveGuideOpen }" :aria-label="t('player.liveGuide')"
          :title="t('player.liveGuide')" :aria-pressed="liveGuideOpen" @click="emit('toggle-live-guide')">
          <Icon icon="lucide:list-video" class="size-6" aria-hidden="true" />
        </Button>

        <Button type="button"
          class="grid size-10 place-items-center rounded border-0 bg-transparent p-0 text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :aria-label="isFullscreen ? t('player.exitFullscreen') : t('player.fullscreen')" @click="toggleFullscreen">
          <Icon :icon="isFullscreen ? 'lucide:minimize' : 'lucide:maximize'" class="size-6" aria-hidden="true" />
        </Button>
      </div>
    </div>
  </div>
</template>
