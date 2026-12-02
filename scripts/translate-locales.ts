// Automatically translates src/locales/en.json into target locale files using a free translate API.
// Preserves {placeholder} tokens, nested JSON structure, and existing translations.
//
// Usage:
//   npm run i18n:translate -- --dry-run
//   npm run i18n:translate -- --locales=es,fr --limit=50
//   npm run i18n:translate -- --provider=google --delay=150

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

type LocaleMessages = Record<string, unknown>
type ProviderName = 'google' | 'libretranslate' | 'mymemory'

interface TargetLocale {
  /** Output filename in src/locales/<code>.json */
  code: string
  /** Primary language code sent to the translation API */
  providerCode: string
  /** Fallback language code if providerCode is rejected */
  fallbackCode?: string
  label: string
}

export const TARGET_LOCALES: readonly TargetLocale[] = [
  { code: 'zh-CN', providerCode: 'zh-CN', label: 'Mandarin Chinese' },
  { code: 'hi', providerCode: 'hi', label: 'Hindi' },
  { code: 'es', providerCode: 'es', label: 'Spanish' },
  { code: 'ar', providerCode: 'ar', label: 'Modern Standard Arabic' },
  { code: 'fr', providerCode: 'fr', label: 'French' },
  { code: 'bn', providerCode: 'bn', label: 'Bengali' },
  { code: 'pt', providerCode: 'pt', label: 'Portuguese' },
  { code: 'id', providerCode: 'id', label: 'Indonesian' },
  { code: 'ur', providerCode: 'ur', label: 'Urdu' },
  { code: 'ru', providerCode: 'ru', label: 'Russian' },
  { code: 'ja', providerCode: 'ja', label: 'Japanese' },
  { code: 'pcm', providerCode: 'pcm', fallbackCode: 'en', label: 'Nigerian Pidgin' },
  { code: 'arz', providerCode: 'arz', fallbackCode: 'ar', label: 'Egyptian Arabic' },
  { code: 'mr', providerCode: 'mr', label: 'Marathi' },
  { code: 'vi', providerCode: 'vi', label: 'Vietnamese' },
  { code: 'te', providerCode: 'te', label: 'Telugu' },
  { code: 'sw', providerCode: 'sw', label: 'Swahili' },
  { code: 'ha', providerCode: 'ha', label: 'Hausa' },
  { code: 'tr', providerCode: 'tr', label: 'Turkish' },
  { code: 'pnb', providerCode: 'pa', label: 'Western Punjabi' },
  { code: 'tl', providerCode: 'tl', label: 'Tagalog' },
  { code: 'ta', providerCode: 'ta', label: 'Tamil' },
  { code: 'yue', providerCode: 'yue', fallbackCode: 'zh-TW', label: 'Yue Chinese (Cantonese)' },
  { code: 'it', providerCode: 'it', label: 'Italian' },
  { code: 'gu', providerCode: 'gu', label: 'Gujarati' },
  { code: 'kn', providerCode: 'kn', label: 'Kannada' },
  { code: 'apc', providerCode: 'apc', fallbackCode: 'ar', label: 'Levantine Arabic' },
  { code: 'apd', providerCode: 'apd', fallbackCode: 'ar', label: 'Sudanese Arabic' },
  { code: 'de', providerCode: 'de', label: 'German' },
  { code: 'et', providerCode: 'et', label: 'Estonian' },
]

const LOCALES_DIR = fileURLToPath(new URL('../src/locales/', import.meta.url))
const BATCH_SEPARATOR = '\n[[[FLIXER_SEP]]]\n'
const BATCH_MAX_CHARS = 1800
const BATCH_MAX_ITEMS = 20

function parseArgs(argv: string[]) {
  const options = {
    locales: null as string[] | null,
    provider: 'google' as ProviderName,
    limit: Infinity,
    delayMs: 150,
    force: false,
    dryRun: false,
  }
  for (const arg of argv) {
    if (arg === '--force') options.force = true
    else if (arg === '--dry-run') options.dryRun = true
    else if (arg.startsWith('--locales=')) {
      options.locales = arg.slice('--locales='.length).split(',').map((s) => s.trim()).filter(Boolean)
    } else if (arg.startsWith('--provider=')) {
      const p = arg.slice('--provider='.length).trim()
      if (p === 'google' || p === 'libretranslate' || p === 'mymemory') options.provider = p
      else throw new Error(`Unsupported provider "${p}". Use google, libretranslate, or mymemory.`)
    } else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length))
      if (Number.isFinite(n) && n > 0) options.limit = Math.floor(n)
    } else if (arg.startsWith('--delay=')) {
      const n = Number(arg.slice('--delay='.length))
      if (Number.isFinite(n) && n >= 0) options.delayMs = n
    }
  }
  return options
}

function asObject(value: unknown): LocaleMessages {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  return value as LocaleMessages
}

function flatten(obj: LocaleMessages, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  for (const [key, value] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      flatten(asObject(value), full, out)
    } else if (typeof value === 'string') {
      out[full] = value
    }
  }
  return out
}

/** Builds a nested JSON object matching the key order of `template` using values from `flat`. */
function rebuildLikeSource(template: LocaleMessages, flat: Record<string, string>, prefix = ''): LocaleMessages {
  const out: LocaleMessages = {}
  for (const [key, value] of Object.entries(template)) {
    const full = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      const nested = rebuildLikeSource(asObject(value), flat, full)
      if (Object.keys(nested).length > 0) out[key] = nested
    } else if (typeof flat[full] === 'string' && flat[full] !== '') {
      out[key] = flat[full]
    }
  }
  return out
}

function placeholders(value: string): string {
  return [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')
}

function maskPlaceholders(text: string): { masked: string; tokens: string[] } {
  const tokens: string[] = []
  const masked = text.replace(/\{(\w+)\}/g, (full) => {
    const idx = tokens.length
    tokens.push(full)
    return `__PH_${idx}__`
  })
  return { masked, tokens }
}

function restorePlaceholders(text: string, tokens: string[]): string {
  return text.replace(/__\s*PH_(\d+)\s*__/gi, (match, indexStr) => {
    const token = tokens[Number(indexStr)]
    return token ?? match
  })
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function translateGoogle(text: string, target: string): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(text)}`
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'flixer-i18n-translator/1.0' } })
    if (res.status === 429 || res.status >= 500) {
      await sleep(1000 * Math.pow(2, attempt))
      continue
    }
    if (!res.ok) throw new Error(`Google Translate HTTP ${res.status}`)
    const payload = (await res.json()) as unknown[]
    const segments = Array.isArray(payload?.[0]) ? (payload[0] as unknown[][]) : []
    return segments.map((seg) => (typeof seg?.[0] === 'string' ? seg[0] : '')).join('')
  }
  throw new Error('Google Translate rate limit exceeded after retries')
}

async function translateLibre(text: string, target: string): Promise<string> {
  const endpoint = process.env.LIBRETRANSLATE_URL || 'https://libretranslate.com/translate'
  const apiKey = process.env.LIBRETRANSLATE_API_KEY
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: text, source: 'en', target, format: 'text', ...(apiKey ? { api_key: apiKey } : {}) }),
  })
  if (!res.ok) throw new Error(`LibreTranslate HTTP ${res.status}`)
  const payload = (await res.json()) as { translatedText?: string }
  if (typeof payload.translatedText !== 'string') throw new Error('LibreTranslate returned empty text')
  return payload.translatedText
}

async function translateMyMemory(text: string, target: string): Promise<string> {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`en|${target}`)}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`)
  const payload = (await res.json()) as { responseData?: { translatedText?: string }; responseStatus?: number }
  if (payload.responseStatus && payload.responseStatus !== 200) {
    throw new Error(`MyMemory status ${payload.responseStatus}`)
  }
  return payload.responseData?.translatedText ?? ''
}

async function translateText(provider: ProviderName, text: string, target: string): Promise<string> {
  if (provider === 'libretranslate') return translateLibre(text, target)
  if (provider === 'mymemory') return translateMyMemory(text, target)
  return translateGoogle(text, target)
}

async function translateBatch(
  provider: ProviderName,
  items: Array<{ key: string; source: string; masked: string; tokens: string[] }>,
  targetCode: string,
): Promise<Map<string, string>> {
  const results = new Map<string, string>()
  if (items.length === 0) return results

  if (items.length > 1) {
    try {
      const joined = items.map((item) => item.masked).join(BATCH_SEPARATOR)
      const translatedJoined = await translateText(provider, joined, targetCode)
      const parts = translatedJoined.split(/\n?\[\[\[FLIXER_SEP\]\]\]\n?/)
      if (parts.length === items.length) {
        let allValid = true
        for (let i = 0; i < items.length; i++) {
          const restored = restorePlaceholders(parts[i].trim(), items[i].tokens)
          if (!restored || placeholders(restored) !== placeholders(items[i].source)) {
            allValid = false
            break
          }
          results.set(items[i].key, restored)
        }
        if (allValid) return results
        results.clear()
      }
    } catch {
      // Fall back to individual item translation below.
    }
  }

  for (const item of items) {
    const raw = await translateText(provider, item.masked, targetCode)
    const restored = restorePlaceholders(raw.trim(), item.tokens)
    if (restored && placeholders(restored) === placeholders(item.source)) {
      results.set(item.key, restored)
    }
  }
  return results
}

function writeLocaleFile(filePath: string, sourceTree: LocaleMessages, flat: Record<string, string>) {
  const rebuilt = rebuildLikeSource(sourceTree, flat)
  writeFileSync(filePath, `${JSON.stringify(rebuilt, null, 2)}\n`, 'utf8')
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const sourceTree = asObject(JSON.parse(readFileSync(join(LOCALES_DIR, 'en.json'), 'utf8')))
  const sourceFlat = flatten(sourceTree)
  const sourceKeys = Object.keys(sourceFlat)

  const targets = options.locales
    ? options.locales.map((code) => {
        const known = TARGET_LOCALES.find((t) => t.code.toLowerCase() === code.toLowerCase())
        return known ?? { code, providerCode: code, label: code }
      })
    : TARGET_LOCALES

  console.log(`Source en.json: ${sourceKeys.length} keys | Provider: ${options.provider} | Targets: ${targets.length}`)

  for (const target of targets) {
    const filePath = join(LOCALES_DIR, `${target.code}.json`)
    const existingTree = existsSync(filePath) ? asObject(JSON.parse(readFileSync(filePath, 'utf8'))) : {}
    const existingFlat = flatten(existingTree)

    // Prune stale keys or invalid placeholder strings from existing file.
    const nextFlat: Record<string, string> = {}
    for (const key of sourceKeys) {
      const prev = existingFlat[key]
      if (!options.force && typeof prev === 'string' && prev !== '' && placeholders(prev) === placeholders(sourceFlat[key])) {
        nextFlat[key] = prev
      }
    }

    const pendingKeys = sourceKeys.filter((key) => !(key in nextFlat)).slice(0, options.limit)
    console.log(`\n[${target.code}] ${target.label}: ${Object.keys(nextFlat).length}/${sourceKeys.length} existing, ${pendingKeys.length} to translate`)

    if (options.dryRun || pendingKeys.length === 0) {
      if (!options.dryRun && existsSync(filePath)) {
        writeLocaleFile(filePath, sourceTree, nextFlat)
      }
      continue
    }

    let activeCode = target.providerCode
    let translatedCount = 0
    let idx = 0

    while (idx < pendingKeys.length) {
      const batch: Array<{ key: string; source: string; masked: string; tokens: string[] }> = []
      let chars = 0
      while (idx < pendingKeys.length && batch.length < BATCH_MAX_ITEMS) {
        const key = pendingKeys[idx]
        const source = sourceFlat[key]
        const { masked, tokens } = maskPlaceholders(source)
        if (batch.length > 0 && chars + masked.length > BATCH_MAX_CHARS) break
        batch.push({ key, source, masked, tokens })
        chars += masked.length + BATCH_SEPARATOR.length
        idx++
      }

      let translated: Map<string, string>
      try {
        translated = await translateBatch(options.provider, batch, activeCode)
      } catch (err) {
        if (target.fallbackCode && activeCode !== target.fallbackCode) {
          console.warn(`  [${target.code}] "${activeCode}" failed (${err instanceof Error ? err.message : String(err)}); falling back to "${target.fallbackCode}"`)
          activeCode = target.fallbackCode
          translated = await translateBatch(options.provider, batch, activeCode)
        } else {
          console.error(`  [${target.code}] batch failed: ${err instanceof Error ? err.message : String(err)}`)
          break
        }
      }

      for (const [key, value] of translated) {
        nextFlat[key] = value
        translatedCount++
      }

      if (translatedCount > 0 && translatedCount % 100 === 0) {
        writeLocaleFile(filePath, sourceTree, nextFlat)
        console.log(`  [${target.code}] saved progress: ${Object.keys(nextFlat).length}/${sourceKeys.length}`)
      }
      if (options.delayMs > 0) await sleep(options.delayMs)
    }

    writeLocaleFile(filePath, sourceTree, nextFlat)
    console.log(`[${target.code}] done: +${translatedCount} (${Object.keys(nextFlat).length}/${sourceKeys.length} total)`)
  }
}

void main().catch((error) => {
  console.error(error)
  process.exit(1)
})
