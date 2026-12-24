<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getPreferences, updatePreferences } from '../../api'
import { notify } from '../../composables/notify'
import { languageName } from '../../composables/subtitles'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiSelect from '../ui/UiSelect.vue'
import SettingsSwitchRow from './SettingsSwitchRow.vue'

const { t, locale } = useI18n()
const autoSkipIntroCredits = ref(true)
const savedAutoSkipIntroCredits = ref(true)
const emulateLyricWordTiming = ref(true)
const savedEmulateLyricWordTiming = ref(true)
const audioLanguage = ref('')
const savedAudioLanguage = ref('')
const defaultSubtitleLanguage = ref('')
const savedDefaultSubtitleLanguage = ref('')
const defaultPlaybackHeight = ref(0)
const savedDefaultPlaybackHeight = ref(0)
const autoPlayNextEpisode = ref(true)
const savedAutoPlayNextEpisode = ref(true)
const autoCropBlackBars = ref(true)
const savedAutoCropBlackBars = ref(true)
const isLoading = ref(true)
const isSaving = ref(false)
const savedKey = ref<string | null>(null)
let savedTimer: ReturnType<typeof setTimeout> | undefined

function markSaved(key: string) {
  savedKey.value = key
  clearTimeout(savedTimer)
  savedTimer = setTimeout(() => {
    if (savedKey.value === key) savedKey.value = null
  }, 2000)
}

const audioLanguages = computed(() =>
  ['ar', 'cs', 'da', 'de', 'el', 'en', 'es', 'fi', 'fr', 'he', 'hi', 'hu', 'id', 'it', 'ja', 'ko', 'ms', 'nl', 'no', 'pl', 'pt', 'pt-BR', 'pt-PT', 'ro', 'ru', 'sv', 'th', 'tr', 'uk', 'vi', 'zh', 'zh-Hans', 'zh-Hant']
    .map((code) => ({ code, name: languageName(code, locale.value) }))
    .sort((left, right) => left.name.localeCompare(right.name, locale.value)),
)

const qualityOptions = computed(() => [
  { value: '0', label: t('settings.playback.qualityOriginal') },
  { value: '1080', label: '1080p' },
  { value: '720', label: '720p' },
  { value: '480', label: '480p' },
  { value: '360', label: '360p' },
])

const subtitleOptions = computed(() => [
  { value: '', label: t('settings.playback.subtitleRemember') },
  { value: 'off', label: t('settings.playback.subtitleOff') },
  ...audioLanguages.value.map((language) => ({ value: language.code, label: language.name })),
])

async function load() {
  const [error, preferences] = await catchError(getPreferences())
  if (error) {
    console.error('[settings] playback preferences load failed', error)
    notify.error(describeRequestError(error, t('settings.playback.loadFailed')))
    return
  }
  const p = preferences as unknown as Record<string, unknown>
  autoSkipIntroCredits.value = preferences.autoSkipIntroCredits ?? true
  savedAutoSkipIntroCredits.value = autoSkipIntroCredits.value
  emulateLyricWordTiming.value = preferences.emulateLyricWordTiming ?? true
  savedEmulateLyricWordTiming.value = emulateLyricWordTiming.value
  audioLanguage.value = preferences.audioLanguage ?? ''
  savedAudioLanguage.value = audioLanguage.value
  defaultSubtitleLanguage.value = typeof p.defaultSubtitleLanguage === 'string' ? p.defaultSubtitleLanguage : ''
  savedDefaultSubtitleLanguage.value = defaultSubtitleLanguage.value
  defaultPlaybackHeight.value = typeof p.defaultPlaybackHeight === 'number' ? p.defaultPlaybackHeight : 0
  savedDefaultPlaybackHeight.value = defaultPlaybackHeight.value
  autoPlayNextEpisode.value = p.autoPlayNextEpisode !== false
  savedAutoPlayNextEpisode.value = autoPlayNextEpisode.value
  autoCropBlackBars.value = p.autoCropBlackBars !== false
  savedAutoCropBlackBars.value = autoCropBlackBars.value
}

async function saveAutoSkip(value: boolean) {
  autoSkipIntroCredits.value = value
  isSaving.value = true
  const [error] = await catchError(updatePreferences({ autoSkipIntroCredits: value }))
  if (error) {
    autoSkipIntroCredits.value = savedAutoSkipIntroCredits.value
    notify.error(describeRequestError(error, t('settings.playback.saveFailed')))
  } else {
    savedAutoSkipIntroCredits.value = value
    markSaved('autoSkipIntroCredits')
  }
  isSaving.value = false
}

async function saveLyricWordTiming(value: boolean) {
  emulateLyricWordTiming.value = value
  isSaving.value = true
  const [error] = await catchError(updatePreferences({ emulateLyricWordTiming: value }))
  if (error) {
    emulateLyricWordTiming.value = savedEmulateLyricWordTiming.value
    notify.error(describeRequestError(error, t('settings.playback.saveFailed')))
  } else {
    savedEmulateLyricWordTiming.value = value
    markSaved('emulateLyricWordTiming')
  }
  isSaving.value = false
}

async function saveAudioLanguage() {
  isSaving.value = true
  const [error] = await catchError(updatePreferences({ audioLanguage: audioLanguage.value || null }))
  if (error) {
    audioLanguage.value = savedAudioLanguage.value
    notify.error(describeRequestError(error, t('settings.playback.saveFailed')))
  } else {
    savedAudioLanguage.value = audioLanguage.value
    markSaved('audioLanguage')
  }
  isSaving.value = false
}

async function saveSubtitleLanguage() {
  isSaving.value = true
  const [error] = await catchError(updatePreferences({ defaultSubtitleLanguage: defaultSubtitleLanguage.value || null } as never))
  if (error) {
    defaultSubtitleLanguage.value = savedDefaultSubtitleLanguage.value
    notify.error(describeRequestError(error, t('settings.playback.saveFailed')))
  } else {
    savedDefaultSubtitleLanguage.value = defaultSubtitleLanguage.value
    markSaved('defaultSubtitleLanguage')
  }
  isSaving.value = false
}

async function savePlaybackHeight(value: number) {
  defaultPlaybackHeight.value = value
  isSaving.value = true
  const [error] = await catchError(updatePreferences({ defaultPlaybackHeight: value || null } as never))
  if (error) {
    defaultPlaybackHeight.value = savedDefaultPlaybackHeight.value
    notify.error(describeRequestError(error, t('settings.playback.saveFailed')))
  } else {
    savedDefaultPlaybackHeight.value = value
    markSaved('defaultPlaybackHeight')
  }
  isSaving.value = false
}

async function saveAutoPlayNext(value: boolean) {
  autoPlayNextEpisode.value = value
  isSaving.value = true
  const [error] = await catchError(updatePreferences({ autoPlayNextEpisode: value } as never))
  if (error) {
    autoPlayNextEpisode.value = savedAutoPlayNextEpisode.value
    notify.error(describeRequestError(error, t('settings.playback.saveFailed')))
  } else {
    savedAutoPlayNextEpisode.value = value
    markSaved('autoPlayNextEpisode')
  }
  isSaving.value = false
}

async function saveAutoCrop(value: boolean) {
  autoCropBlackBars.value = value
  isSaving.value = true
  const [error] = await catchError(updatePreferences({ autoCropBlackBars: value } as never))
  if (error) {
    autoCropBlackBars.value = savedAutoCropBlackBars.value
    notify.error(describeRequestError(error, t('settings.playback.saveFailed')))
  } else {
    savedAutoCropBlackBars.value = value
    markSaved('autoCropBlackBars')
  }
  isSaving.value = false
}

onMounted(() => {
  void load().finally(() => {
    isLoading.value = false
  })
})
</script>

<template>
  <section aria-labelledby="default-playback-heading" class="space-y-6">
    <div>
      <h2 id="default-playback-heading" class="text-lg font-semibold text-white">{{ t('settings.playback.title') }}</h2>
      <p class="mt-1 text-sm text-flixer-muted">{{ t('settings.playback.description') }}</p>
    </div>

    <div class="grid grid-cols-1 gap-4 xl:grid-cols-3">
      <div class="rounded-xl border border-flixer-border/70 bg-flixer-surface/45 p-5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium text-white">{{ t('settings.playback.defaultQuality') }}</span>
          <span v-if="savedKey === 'defaultPlaybackHeight'" class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
            <Icon icon="lucide:check" class="size-3" aria-hidden="true" />{{ t('settings.savedBadge') }}
          </span>
        </div>
        <p class="mb-3 mt-1 text-xs text-flixer-muted">{{ t('settings.playback.defaultQualityDescription') }}</p>
        <UiSelect
          :model-value="String(defaultPlaybackHeight)"
          :aria-label="t('settings.playback.defaultQuality')"
          :disabled="isLoading || isSaving"
          :options="qualityOptions"
          @update:model-value="savePlaybackHeight(Number($event))"
        />
      </div>

      <div class="rounded-xl border border-flixer-border/70 bg-flixer-surface/45 p-5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium text-white">{{ t('settings.playback.audioLanguage') }}</span>
          <span v-if="savedKey === 'audioLanguage'" class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
            <Icon icon="lucide:check" class="size-3" aria-hidden="true" />{{ t('settings.savedBadge') }}
          </span>
        </div>
        <p class="mb-3 mt-1 text-xs text-flixer-muted">{{ t('settings.playback.audioLanguageDescription') }}</p>
        <UiSelect
          v-model="audioLanguage"
          :aria-label="t('settings.playback.audioLanguage')"
          :disabled="isLoading || isSaving"
          :options="[{ value: '', label: t('settings.playback.audioLanguageDefault') }, ...audioLanguages.map((language) => ({ value: language.code, label: language.name }))]"
          @update:model-value="saveAudioLanguage"
        />
      </div>

      <div class="rounded-xl border border-flixer-border/70 bg-flixer-surface/45 p-5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium text-white">{{ t('settings.playback.subtitleLanguage') }}</span>
          <span v-if="savedKey === 'defaultSubtitleLanguage'" class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
            <Icon icon="lucide:check" class="size-3" aria-hidden="true" />{{ t('settings.savedBadge') }}
          </span>
        </div>
        <p class="mb-3 mt-1 text-xs text-flixer-muted">{{ t('settings.playback.subtitleLanguageDescription') }}</p>
        <UiSelect
          v-model="defaultSubtitleLanguage"
          :aria-label="t('settings.playback.subtitleLanguage')"
          :disabled="isLoading || isSaving"
          :options="subtitleOptions"
          @update:model-value="saveSubtitleLanguage"
        />
      </div>
    </div>

    <div class="overflow-hidden rounded-xl border border-flixer-border/70 bg-flixer-surface/45 divide-y divide-flixer-border/50">
      <SettingsSwitchRow
        :model-value="autoSkipIntroCredits"
        icon="lucide:fast-forward"
        :title="t('settings.playback.autoSkipIntroCredits')"
        :description="t('settings.playback.autoSkipIntroCreditsDescription')"
        :disabled="isLoading || isSaving"
        :saved="savedKey === 'autoSkipIntroCredits'"
        @update:model-value="saveAutoSkip"
      />
      <SettingsSwitchRow
        :model-value="autoPlayNextEpisode"
        icon="lucide:skip-forward"
        :title="t('settings.playback.autoPlayNext')"
        :description="t('settings.playback.autoPlayNextDescription')"
        :disabled="isLoading || isSaving"
        :saved="savedKey === 'autoPlayNextEpisode'"
        @update:model-value="saveAutoPlayNext"
      />
      <SettingsSwitchRow
        :model-value="autoCropBlackBars"
        icon="lucide:crop"
        :title="t('settings.playback.autoCropBlackBars')"
        :description="t('settings.playback.autoCropBlackBarsDescription')"
        :disabled="isLoading || isSaving"
        :saved="savedKey === 'autoCropBlackBars'"
        @update:model-value="saveAutoCrop"
      />
      <SettingsSwitchRow
        :model-value="emulateLyricWordTiming"
        icon="lucide:mic-vocal"
        :title="t('settings.playback.emulateLyricWordTiming')"
        :description="t('settings.playback.emulateLyricWordTimingDescription')"
        :disabled="isLoading || isSaving"
        :saved="savedKey === 'emulateLyricWordTiming'"
        @update:model-value="saveLyricWordTiming"
      />
    </div>
  </section>
</template>
