<script setup lang="ts">
import { Icon } from '@iconify/vue'
import ePub, { type Book as EpubBook, type NavItem, type Rendition } from 'epubjs'
import JSZip from 'jszip'
import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { getBookDeliveryInfo, getWatchProgress, saveWatchProgress } from '../api'
import { describeRequestError } from '../composables/useProfile'
import { catchError } from '../utils/catchError'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

const props = defineProps<{ id: string }>()
const router = useRouter()
const { t } = useI18n()

type ReaderTheme = 'dark' | 'sepia' | 'light'

const loading = ref(true)
const rendering = ref(false)
const error = ref('')
const title = ref('')
const format = ref('')
const theme = ref<ReaderTheme>('dark')
const fontSize = ref(15)
const tocOpen = ref(false)
const appearanceOpen = ref(false)
const toc = ref<Array<{ label: string; href: string }>>([])

const progressPercent = ref(0)
const currentPage = ref(1)
const totalPages = ref(1)

const epubHost = ref<HTMLElement | null>(null)
const pdfCanvas = ref<HTMLCanvasElement | null>(null)
const cbzImageUrl = ref<string | null>(null)
const txtContent = ref('')

let epubBook: EpubBook | null = null
let epubRendition: Rendition | null = null
let pdfTask: pdfjsLib.PDFDocumentLoadingTask | null = null
let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null
let cbzEntries: JSZip.JSZipObject[] = []
let currentCfi = ''
let saveTimer: ReturnType<typeof setTimeout> | undefined

const themeClasses = computed(() => {
  if (theme.value === 'sepia') return 'bg-[#f4ecd8] text-[#3b2f1e]'
  if (theme.value === 'light') return 'bg-[#fafafa] text-zinc-900'
  return 'bg-flixer-background text-flixer-text'
})

const chromeClasses = computed(() => {
  if (theme.value === 'sepia') return 'border-[#dfd2b5] bg-[#ebe0c6]/90 text-[#3b2f1e]'
  if (theme.value === 'light') return 'border-zinc-200 bg-white/90 text-zinc-900'
  return 'border-white/10 bg-flixer-surface/85 text-white'
})

const chromeButtonClass = computed(() => {
  if (theme.value === 'sepia') return 'text-[#3b2f1e]/80 hover:bg-[#3b2f1e]/10 hover:text-[#3b2f1e]'
  if (theme.value === 'light') return 'text-zinc-600 hover:bg-zinc-900/10 hover:text-zinc-900'
  return 'text-white/80 hover:bg-white/10 hover:text-white'
})

const mutedTextClass = computed(() => {
  if (theme.value === 'sepia') return 'text-[#6e5a40]'
  if (theme.value === 'light') return 'text-zinc-500'
  return 'text-flixer-muted'
})

function queueSaveProgress(position: number, duration: number, locator?: string) {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    void saveWatchProgress(props.id, position, duration, locator).catch(() => undefined)
  }, 600)
}

async function flushProgress() {
  clearTimeout(saveTimer)
  if (!format.value || loading.value || error.value) return
  if (format.value === 'epub') {
    if (!currentCfi) return
    await saveWatchProgress(props.id, progressPercent.value, 100, currentCfi).catch(() => undefined)
  } else if (format.value === 'pdf' || format.value === 'cbz') {
    await saveWatchProgress(props.id, currentPage.value, totalPages.value, String(currentPage.value)).catch(() => undefined)
  } else if (format.value === 'txt') {
    await saveWatchProgress(props.id, progressPercent.value, 100, String(progressPercent.value)).catch(() => undefined)
  }
}

function applyEpubTheme() {
  if (!epubRendition) return
  const darkBg =
    (typeof window !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--color-flixer-background').trim()
      : '') || '#080811'
  const colors =
    theme.value === 'sepia'
      ? { bg: '#f4ecd8', fg: '#3b2f1e', link: '#7c4a1d', scheme: 'light' }
      : theme.value === 'light'
        ? { bg: '#fafafa', fg: '#18181b', link: '#2563eb', scheme: 'light' }
        : { bg: darkBg, fg: '#e5e7eb', link: '#a78bfa', scheme: 'dark' }
  epubRendition.themes.default({
    'html, body': {
      background: `${colors.bg} !important`,
      'background-color': `${colors.bg} !important`,
      color: `${colors.fg} !important`,
      'color-scheme': colors.scheme,
      'font-family': `'Georgia', 'Charter', 'Times New Roman', serif !important`,
      'font-size': `${fontSize.value}px !important`,
      'line-height': '1.7 !important',
    },
    body: {
      padding: '8px 12px !important',
      margin: '0 auto !important',
    },
    'body *': {
      'background-color': 'transparent !important',
      color: 'inherit !important',
    },
    'p, li': {
      'font-size': `${fontSize.value}px !important`,
      'line-height': '1.7 !important',
    },
    'h1, h2, h3, h4': {
      color: `${colors.fg} !important`,
      'font-family': `system-ui, -apple-system, sans-serif !important`,
      'line-height': '1.3 !important',
    },
    a: {
      color: `${colors.link} !important`,
    },
    'img, image': {
      'max-width': '100% !important',
      'max-height': '76vh !important',
      width: 'auto !important',
      height: 'auto !important',
      display: 'block !important',
      margin: '0 auto !important',
      'object-fit': 'contain !important',
    },
    svg: {
      'max-width': '100% !important',
      'max-height': '76vh !important',
      width: '100% !important',
      height: 'auto !important',
      display: 'block !important',
      margin: '0 auto !important',
    },
  })
  epubRendition.themes.fontSize(`${fontSize.value}px`)
}

watch([theme, fontSize], () => {
  applyEpubTheme()
})

watch(tocOpen, async () => {
  await nextTick()
  const el = epubHost.value
  if (epubRendition && el) {
    epubRendition.resize(el.clientWidth, el.clientHeight)
  }
})

async function renderPdfPage(pageNum: number) {
  if (!pdfDoc || !pdfCanvas.value) return
  const clamped = Math.max(1, Math.min(totalPages.value, pageNum))
  currentPage.value = clamped
  progressPercent.value = Math.round((clamped / Math.max(1, totalPages.value)) * 100)
  const page = await pdfDoc.getPage(clamped)
  const scale = Math.min(2.2, Math.max(1.1, (window.innerWidth - 48) / page.getViewport({ scale: 1 }).width))
  const viewport = page.getViewport({ scale })
  const canvas = pdfCanvas.value
  canvas.width = viewport.width
  canvas.height = viewport.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  await page.render({ canvasContext: ctx, viewport, canvas }).promise
  queueSaveProgress(clamped, totalPages.value, String(clamped))
}

async function renderCbzPage(pageNum: number) {
  if (cbzEntries.length === 0) return
  const clamped = Math.max(1, Math.min(cbzEntries.length, pageNum))
  currentPage.value = clamped
  progressPercent.value = Math.round((clamped / cbzEntries.length) * 100)
  const blob = await cbzEntries[clamped - 1]!.async('blob')
  if (cbzImageUrl.value) URL.revokeObjectURL(cbzImageUrl.value)
  cbzImageUrl.value = URL.createObjectURL(blob)
  queueSaveProgress(clamped, cbzEntries.length, String(clamped))
}

function flattenToc(items: NavItem[]): Array<{ label: string; href: string }> {
  const out: Array<{ label: string; href: string }> = []
  for (const item of items) {
    out.push({ label: item.label.trim(), href: item.href })
    if (item.subitems?.length) out.push(...flattenToc(item.subitems))
  }
  return out
}

async function prevPage() {
  if (format.value === 'epub') await epubRendition?.prev()
  else if (format.value === 'pdf') await renderPdfPage(currentPage.value - 1)
  else if (format.value === 'cbz') await renderCbzPage(currentPage.value - 1)
}

async function nextPage() {
  if (format.value === 'epub') await epubRendition?.next()
  else if (format.value === 'pdf') await renderPdfPage(currentPage.value + 1)
  else if (format.value === 'cbz') await renderCbzPage(currentPage.value + 1)
}

async function openTocItem(href: string) {
  tocOpen.value = false
  await epubRendition?.display(href)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') void prevPage()
  else if (event.key === 'ArrowRight') void nextPage()
  else if (event.key === 'Escape' && tocOpen.value) tocOpen.value = false
}

async function load() {
  loading.value = true
  error.value = ''
  const [infoErr, info] = await catchError(getBookDeliveryInfo(props.id))
  if (infoErr) {
    error.value = describeRequestError(infoErr)
    loading.value = false
    return
  }
  title.value = info.title
  format.value = info.format.toLowerCase()

  const [, progress] = await catchError(getWatchProgress(props.id))
  const savedLocator = progress?.locator ?? null
  const savedPos = progress?.positionSeconds ?? 0

  const [fetchErr, res] = await catchError(fetch(info.url, { credentials: 'omit' }))
  if (fetchErr || !res.ok) {
    error.value = 'Could not load book file.'
    loading.value = false
    return
  }
  const buffer = await res.arrayBuffer()
  rendering.value = format.value === 'epub'
  loading.value = false
  await nextTick()

  if (format.value === 'epub' && epubHost.value) {
    try {
      epubBook = ePub(buffer)
      epubRendition = epubBook.renderTo(epubHost.value, { width: '100%', height: '100%', spread: 'none' })
      applyEpubTheme()
      let touchStartX = 0
      let touchStartY = 0
      epubRendition.on('touchstart', (e: TouchEvent) => {
        const t0 = e.changedTouches?.[0]
        if (!t0) return
        touchStartX = t0.clientX
        touchStartY = t0.clientY
      })
      epubRendition.on('touchend', (e: TouchEvent) => {
        const t0 = e.changedTouches?.[0]
        if (!t0) return
        const dx = t0.clientX - touchStartX
        const dy = t0.clientY - touchStartY
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          if (dx < 0) void nextPage()
          else void prevPage()
        }
      })
      epubRendition.on('rendered', () => {
        applyEpubTheme()
      })
      epubRendition.on('relocated', (location: { start: { cfi: string; percentage?: number } }) => {
        currentCfi = location.start.cfi
        const locPct =
          typeof location.start.percentage === 'number' && Number.isFinite(location.start.percentage)
            ? location.start.percentage
            : epubBook?.locations?.percentageFromCfi(currentCfi)
        if (typeof locPct === 'number' && Number.isFinite(locPct)) {
          progressPercent.value = Math.round(locPct * 100)
        }
        queueSaveProgress(progressPercent.value, 100, currentCfi)
      })
      await epubRendition.display(savedLocator || undefined)
      rendering.value = false
      void epubBook.loaded.navigation.then((nav) => {
        toc.value = flattenToc(nav.toc)
      }).catch(() => undefined)
      void epubBook.locations.generate(1024).then(() => {
        if (currentCfi && epubBook) {
          const pct = epubBook.locations.percentageFromCfi(currentCfi)
          if (typeof pct === 'number' && Number.isFinite(pct)) {
            progressPercent.value = Math.round(pct * 100)
          }
        }
      }).catch(() => undefined)
    } finally {
      rendering.value = false
    }
  } else if (format.value === 'pdf') {
    pdfTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) })
    pdfDoc = await pdfTask.promise
    totalPages.value = pdfDoc.numPages
    const start = savedLocator ? Number(savedLocator) : savedPos > 0 ? savedPos : 1
    await renderPdfPage(Number.isFinite(start) && start >= 1 ? start : 1)
  } else if (format.value === 'cbz') {
    const zip = await JSZip.loadAsync(buffer)
    cbzEntries = Object.values(zip.files)
      .filter((entry) => !entry.dir && /\.(jpe?g|png|webp|gif)$/i.test(entry.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    totalPages.value = cbzEntries.length || 1
    const start = savedLocator ? Number(savedLocator) : savedPos > 0 ? savedPos : 1
    await renderCbzPage(Number.isFinite(start) && start >= 1 ? start : 1)
  } else if (format.value === 'txt') {
    txtContent.value = new TextDecoder().decode(buffer)
  } else {
    error.value = `Unsupported book format: ${format.value}`
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  void load()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  void flushProgress()
  epubRendition?.destroy()
  epubBook?.destroy()
  void pdfTask?.destroy()
  if (cbzImageUrl.value) URL.revokeObjectURL(cbzImageUrl.value)
})
</script>

<template>
  <div class="flex h-dvh flex-col overflow-hidden transition-colors duration-200" :class="themeClasses">
    <header class="relative z-40 flex h-12 shrink-0 items-center justify-between gap-2 border-b px-2.5 backdrop-blur-md transition-colors sm:h-13 sm:gap-3 sm:px-4" :class="chromeClasses">
      <div class="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2.5">
        <button
          type="button"
          class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded px-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-flixer-accent sm:px-2.5"
          :class="chromeButtonClass"
          aria-label="Back"
          @click="router.back()"
        >
          <Icon icon="lucide:arrow-left" class="size-4" aria-hidden="true" />
          <span class="hidden sm:inline">{{ t('common.back') }}</span>
        </button>
        <h1 class="truncate text-sm font-semibold sm:text-base">{{ title || t('home.itemType.book') }}</h1>
        <span
          v-if="format"
          class="hidden shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider sm:inline-block"
          :class="theme === 'dark' ? 'bg-white/10 text-white/70' : 'bg-black/10 text-current opacity-70'"
        >
          {{ format }}
        </span>
      </div>

      <div class="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          v-if="toc.length > 0"
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded px-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-flixer-accent sm:px-2.5"
          :class="[chromeButtonClass, tocOpen ? (theme === 'dark' ? 'bg-white/15 text-white' : 'bg-black/10') : '']"
          :aria-label="t('books.toc')"
          @click="tocOpen = !tocOpen; appearanceOpen = false"
        >
          <Icon icon="lucide:list" class="size-4" aria-hidden="true" />
          <span class="hidden sm:inline">{{ t('books.toc') }}</span>
        </button>

        <template v-if="format === 'epub' || format === 'txt'">
          <button
            type="button"
            class="inline-flex h-8 items-center gap-1 rounded px-2 text-xs font-semibold transition md:hidden"
            :class="[chromeButtonClass, appearanceOpen ? (theme === 'dark' ? 'bg-white/15 text-white' : 'bg-black/10') : '']"
            aria-label="Reader appearance"
            @click="appearanceOpen = !appearanceOpen; tocOpen = false"
          >
            <span>Aa</span>
          </button>

          <div
            class="hidden items-center rounded border p-0.5 md:flex"
            :class="theme === 'dark' ? 'border-white/10 bg-white/5' : theme === 'sepia' ? 'border-[#d6c7a5] bg-[#e4d6b7]/70' : 'border-zinc-200 bg-zinc-100'"
          >
            <button
              type="button"
              class="grid h-7 w-7 place-items-center rounded text-xs font-semibold transition"
              :class="chromeButtonClass"
              aria-label="Decrease font size"
              @click="fontSize = Math.max(12, fontSize - 2)"
            >
              A-
            </button>
            <span class="px-1.5 text-[11px] font-medium tabular-nums" :class="mutedTextClass">{{ fontSize }}</span>
            <button
              type="button"
              class="grid h-7 w-7 place-items-center rounded text-xs font-semibold transition"
              :class="chromeButtonClass"
              aria-label="Increase font size"
              @click="fontSize = Math.min(28, fontSize + 2)"
            >
              A+
            </button>
          </div>

          <div
            class="hidden items-center gap-0.5 rounded border p-0.5 md:flex"
            role="radiogroup"
            aria-label="Reader theme"
            :class="theme === 'dark' ? 'border-white/10 bg-white/5' : theme === 'sepia' ? 'border-[#d6c7a5] bg-[#e4d6b7]/70' : 'border-zinc-200 bg-zinc-100'"
          >
            <button
              v-for="opt in ([
                { id: 'dark', label: 'Dark', dot: 'bg-[#080811] border-white/40' },
                { id: 'sepia', label: 'Sepia', dot: 'bg-[#f4ecd8] border-[#b49d72]' },
                { id: 'light', label: 'Light', dot: 'bg-white border-zinc-400' },
              ] as const)"
              :key="opt.id"
              type="button"
              role="radio"
              :aria-checked="theme === opt.id"
              class="inline-flex h-7 items-center gap-1.5 rounded px-2 text-xs font-medium transition"
              :class="theme === opt.id
                ? (theme === 'dark' ? 'bg-white/15 text-white shadow-sm' : theme === 'sepia' ? 'bg-[#f4ecd8] text-[#3b2f1e] shadow-sm' : 'bg-white text-zinc-900 shadow-sm')
                : chromeButtonClass"
              @click="theme = opt.id"
            >
              <span class="size-2.5 rounded-full border" :class="opt.dot" aria-hidden="true" />
              <span>{{ opt.label }}</span>
            </button>
          </div>
        </template>
      </div>

      <div
        v-if="appearanceOpen && (format === 'epub' || format === 'txt')"
        class="absolute right-2.5 top-full z-50 mt-2 w-60 rounded-lg border p-3 shadow-2xl backdrop-blur-md md:hidden"
        :class="chromeClasses"
      >
        <div class="mb-3 flex items-center justify-between">
          <span class="text-xs font-semibold uppercase tracking-wider" :class="mutedTextClass">Text Size</span>
          <div
            class="flex items-center rounded border p-0.5"
            :class="theme === 'dark' ? 'border-white/10 bg-white/5' : theme === 'sepia' ? 'border-[#d6c7a5] bg-[#e4d6b7]/70' : 'border-zinc-200 bg-zinc-100'"
          >
            <button
              type="button"
              class="grid h-7 w-8 place-items-center rounded text-xs font-semibold transition"
              :class="chromeButtonClass"
              aria-label="Decrease font size"
              @click="fontSize = Math.max(12, fontSize - 2)"
            >
              A-
            </button>
            <span class="px-2 text-xs font-medium tabular-nums" :class="mutedTextClass">{{ fontSize }}</span>
            <button
              type="button"
              class="grid h-7 w-8 place-items-center rounded text-xs font-semibold transition"
              :class="chromeButtonClass"
              aria-label="Increase font size"
              @click="fontSize = Math.min(28, fontSize + 2)"
            >
              A+
            </button>
          </div>
        </div>
        <div class="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Reader theme">
          <button
            v-for="opt in ([
              { id: 'dark', label: 'Dark', dot: 'bg-[#080811] border-white/40' },
              { id: 'sepia', label: 'Sepia', dot: 'bg-[#f4ecd8] border-[#b49d72]' },
              { id: 'light', label: 'Light', dot: 'bg-white border-zinc-400' },
            ] as const)"
            :key="opt.id"
            type="button"
            role="radio"
            :aria-checked="theme === opt.id"
            class="flex h-8 items-center justify-center gap-1.5 rounded border text-xs font-medium transition"
            :class="theme === opt.id
              ? 'border-flixer-accent bg-flixer-accent/15'
              : (theme === 'dark' ? 'border-white/10' : theme === 'sepia' ? 'border-[#d6c7a5]' : 'border-zinc-200')"
            @click="theme = opt.id"
          >
            <span class="size-2.5 rounded-full border" :class="opt.dot" aria-hidden="true" />
            <span>{{ opt.label }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="relative flex min-h-0 flex-1">
      <div
        v-if="tocOpen && toc.length > 0"
        class="fixed inset-0 top-13 z-20 bg-black/40 backdrop-blur-[1px] sm:hidden"
        @click="tocOpen = false"
      />
      <aside
        v-if="tocOpen && toc.length > 0"
        class="absolute inset-y-0 left-0 z-30 flex w-72 shrink-0 flex-col border-r backdrop-blur-md sm:static"
        :class="chromeClasses"
      >
        <div class="flex items-center justify-between border-b px-4 py-3" :class="theme === 'dark' ? 'border-white/10' : theme === 'sepia' ? 'border-[#dfd2b5]' : 'border-zinc-200'">
          <p class="text-xs font-semibold uppercase tracking-wider" :class="mutedTextClass">{{ t('books.toc') }}</p>
          <button
            type="button"
            class="grid size-7 place-items-center rounded transition"
            :class="chromeButtonClass"
            aria-label="Close contents"
            @click="tocOpen = false"
          >
            <Icon icon="lucide:x" class="size-4" aria-hidden="true" />
          </button>
        </div>
        <div class="flex-1 overflow-y-auto p-2">
          <button
            v-for="item in toc"
            :key="item.href"
            type="button"
            class="block w-full truncate rounded px-3 py-2 text-left text-sm transition"
            :class="chromeButtonClass"
            @click="openTocItem(item.href)"
          >
            {{ item.label }}
          </button>
        </div>
      </aside>

      <main class="relative flex min-w-0 flex-1 items-stretch justify-center overflow-hidden">
        <div v-if="loading" class="flex flex-1 flex-col items-center justify-center gap-3">
          <span class="size-7 animate-spin rounded-full border-2 border-current/20 border-t-flixer-accent" aria-hidden="true" />
          <p class="text-sm" :class="mutedTextClass">{{ t('home.loading') }}</p>
        </div>
        <div v-else-if="error" class="flex flex-1 items-center justify-center px-4">
          <p class="text-sm text-red-400">{{ error }}</p>
        </div>
        <template v-else>
          <div v-if="rendering" class="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3" :class="themeClasses">
            <span class="size-7 animate-spin rounded-full border-2 border-current/20 border-t-flixer-accent" aria-hidden="true" />
            <p class="text-sm" :class="mutedTextClass">{{ t('home.loading') }}</p>
          </div>
          <button
            v-if="format !== 'txt'"
            type="button"
            class="hidden sm:grid absolute inset-y-0 left-0 z-10 w-12 place-items-center opacity-0 transition hover:opacity-100 focus-visible:opacity-100"
            :class="chromeButtonClass"
            aria-label="Previous page"
            @click="prevPage()"
          >
            <Icon icon="lucide:chevron-left" class="size-6" aria-hidden="true" />
          </button>

          <div v-if="format === 'epub'" ref="epubHost" class="mx-auto h-full w-full max-w-3xl px-2 py-2 sm:px-10 sm:py-6" />
          <div v-else-if="format === 'pdf'" class="flex flex-1 items-center justify-center overflow-auto p-4">
            <canvas ref="pdfCanvas" class="max-h-full max-w-full rounded shadow-2xl" />
          </div>
          <div v-else-if="format === 'cbz' && cbzImageUrl" class="flex flex-1 items-center justify-center overflow-auto p-4">
            <img :src="cbzImageUrl" :alt="title" class="max-h-full max-w-full rounded object-contain shadow-2xl" />
          </div>
          <pre
            v-else-if="format === 'txt'"
            class="mx-auto h-full w-full max-w-3xl overflow-y-auto whitespace-pre-wrap px-6 py-8 font-serif leading-relaxed sm:px-10"
            :style="{ fontSize: `${fontSize}px` }"
          >{{ txtContent }}</pre>

          <button
            v-if="format !== 'txt'"
            type="button"
            class="hidden sm:grid absolute inset-y-0 right-0 z-10 w-12 place-items-center opacity-0 transition hover:opacity-100 focus-visible:opacity-100"
            :class="chromeButtonClass"
            aria-label="Next page"
            @click="nextPage()"
          >
            <Icon icon="lucide:chevron-right" class="size-6" aria-hidden="true" />
          </button>
        </template>
      </main>
    </div>

    <footer
      v-if="!loading && !error && format !== 'txt'"
      class="flex h-11 shrink-0 items-center justify-between gap-4 border-t px-4 text-xs backdrop-blur-md transition-colors"
      :class="chromeClasses"
    >
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1 rounded px-2 font-medium transition"
        :class="chromeButtonClass"
        aria-label="Previous page"
        @click="prevPage()"
      >
        <Icon icon="lucide:chevron-left" class="size-4" aria-hidden="true" />
        <span class="hidden sm:inline">Prev</span>
      </button>

      <div class="flex max-w-md flex-1 items-center gap-3">
        <div
          class="h-1 flex-1 overflow-hidden rounded-full"
          :class="theme === 'dark' ? 'bg-white/10' : theme === 'sepia' ? 'bg-[#d6c7a5]' : 'bg-zinc-200'"
        >
          <div
            class="h-full rounded-full bg-flixer-accent transition-[width] duration-200"
            :style="{ width: `${progressPercent}%` }"
          />
        </div>
        <span class="shrink-0 font-medium tabular-nums" :class="mutedTextClass">
          <template v-if="format === 'pdf' || format === 'cbz'">{{ currentPage }} / {{ totalPages }} ({{ progressPercent }}%)</template>
          <template v-else>{{ progressPercent }}%</template>
        </span>
      </div>

      <button
        type="button"
        class="inline-flex h-8 items-center gap-1 rounded px-2 font-medium transition"
        :class="chromeButtonClass"
        aria-label="Next page"
        @click="nextPage()"
      >
        <span class="hidden sm:inline">Next</span>
        <Icon icon="lucide:chevron-right" class="size-4" aria-hidden="true" />
      </button>
    </footer>
  </div>
</template>
