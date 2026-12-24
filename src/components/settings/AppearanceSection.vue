<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getPreferences, updatePreferences, type BrowseSort } from '../../api'
import { notify } from '../../composables/notify'
import { useAppearance } from '../../composables/useAppearance'
import { describeRequestError } from '../../composables/useProfile'
import { THEME_OPTIONS, useTheme, type ThemePreference } from '../../composables/useTheme'
import { catchError } from '../../utils/catchError'
import UiSelect from '../ui/UiSelect.vue'
import SettingsSwitchRow from './SettingsSwitchRow.vue'

const { t } = useI18n()
const { preference: colorMode, setTheme } = useTheme()
const appearance = useAppearance()

const browseColumns = ref(0)
const defaultBrowseSort = ref<BrowseSort>('added')
const reduceMotion = ref(false)
const isLoading = ref(true)
const savedKey = ref<string | null>(null)
let savedTimer: ReturnType<typeof setTimeout> | undefined

function markSaved(key: string) {
  savedKey.value = key
  clearTimeout(savedTimer)
  savedTimer = setTimeout(() => {
    if (savedKey.value === key) savedKey.value = null
  }, 2000)
}

const columnOptions = computed(() => [
  { value: '0', label: t('browse.columnsAuto') },
  ...[2, 3, 4, 5, 6, 7, 8].map((count) => ({ value: String(count), label: t('browse.columnOption', { count }) })),
])

const sortOptions = computed(() => [
  { value: 'added', label: t('browse.sorts.added') },
  { value: 'popular', label: t('browse.sorts.popular') },
  { value: 'title', label: t('browse.sorts.title') },
  { value: 'year', label: t('browse.sorts.year') },
])

const themeOptions = computed(() => [
  { value: '__server__', label: t('settings.appearance.serverDefaultTheme') },
  ...appearance.themes.value.map((entry) => ({ value: entry.id, label: entry.name })),
])

async function load() {
  const [error, prefs] = await catchError(getPreferences())
  if (error) {
    notify.error(describeRequestError(error, t('settings.appearance.loadFailed')))
    return
  }
  const p = prefs as unknown as Record<string, unknown>
  browseColumns.value = typeof p.browseColumns === 'number' ? p.browseColumns : 0
  defaultBrowseSort.value = (typeof p.defaultBrowseSort === 'string' ? p.defaultBrowseSort : 'added') as BrowseSort
  reduceMotion.value = p.reduceMotion === true
  document.documentElement.classList.toggle('reduce-motion', reduceMotion.value)
}

async function savePref(key: string, patch: Record<string, unknown>) {
  const [error] = await catchError(updatePreferences(patch as never))
  if (error) {
    notify.error(describeRequestError(error, t('settings.appearance.saveFailed')))
    return false
  }
  markSaved(key)
  return true
}

function onColorModeChange(mode: string) {
  setTheme(mode as ThemePreference)
  markSaved('colorMode')
}

async function onPresetThemeChange(value: string) {
  await appearance.selectTheme(value === '__server__' ? null : value)
  markSaved('themePreset')
}

async function onColumnsChange(value: number) {
  browseColumns.value = value
  await savePref('browseColumns', { browseColumns: value || null })
}

async function onSortChange(value: string) {
  defaultBrowseSort.value = value as BrowseSort
  await savePref('defaultBrowseSort', { defaultBrowseSort: value })
}

async function onReduceMotionChange(checked: boolean) {
  reduceMotion.value = checked
  document.documentElement.classList.toggle('reduce-motion', checked)
  await savePref('reduceMotion', { reduceMotion: checked })
}

onMounted(() => {
  void load().finally(() => {
    isLoading.value = false
  })
})
</script>

<template>
  <section aria-labelledby="appearance-heading" class="space-y-6">
    <div>
      <h2 id="appearance-heading" class="text-lg font-semibold text-white">{{ t('settings.appearance.title') }}</h2>
      <p class="mt-1 text-sm text-flixer-muted">{{ t('settings.appearance.description') }}</p>
    </div>

    <div class="rounded-xl border border-flixer-border/70 bg-flixer-surface/45 p-5">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <Icon icon="lucide:sun-moon" class="size-4 text-flixer-accent" aria-hidden="true" />
          <span class="text-sm font-medium text-white">{{ t('settings.appearance.colorMode') }}</span>
        </div>
        <span v-if="savedKey === 'colorMode'" class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
          <Icon icon="lucide:check" class="size-3" aria-hidden="true" />{{ t('settings.savedBadge') }}
        </span>
      </div>
      <p class="mb-3.5 mt-1 text-xs text-flixer-muted">{{ t('settings.appearance.colorModeDescription') }}</p>
      <div class="grid grid-cols-3 gap-2.5">
        <button v-for="mode in THEME_OPTIONS" :key="mode" type="button"
          class="flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold capitalize transition focus-visible:outline-2 focus-visible:outline-flixer-accent"
          :class="colorMode === mode ? 'border-flixer-accent bg-flixer-primary/20 text-white shadow-inner shadow-white/5' : 'border-flixer-border/70 bg-flixer-background/50 text-flixer-muted hover:border-white/20 hover:text-white'"
          @click="onColorModeChange(mode)">
          <Icon :icon="mode === 'dark' ? 'lucide:moon' : mode === 'light' ? 'lucide:sun' : 'lucide:monitor'" class="size-3.5" aria-hidden="true" />
          {{ t(`theme.${mode}`, mode) }}
        </button>
      </div>
    </div>

    <div class="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <div v-if="appearance.userSelectionEnabled.value && appearance.themes.value.length > 0"
        class="rounded-xl border border-flixer-border/70 bg-flixer-surface/45 p-5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium text-white">{{ t('settings.appearance.themePreset') }}</span>
          <span v-if="savedKey === 'themePreset'" class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
            <Icon icon="lucide:check" class="size-3" aria-hidden="true" />{{ t('settings.savedBadge') }}
          </span>
        </div>
        <p class="mb-3 mt-1 text-xs text-flixer-muted">{{ t('settings.appearance.themePresetDescription') }}</p>
        <UiSelect
          :model-value="appearance.userThemeId.value ?? '__server__'"
          :aria-label="t('settings.appearance.themePreset')"
          :options="themeOptions"
          @update:model-value="onPresetThemeChange(String($event))"
        />
      </div>

      <div class="rounded-xl border border-flixer-border/70 bg-flixer-surface/45 p-5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium text-white">{{ t('settings.appearance.browseColumns') }}</span>
          <span v-if="savedKey === 'browseColumns'" class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
            <Icon icon="lucide:check" class="size-3" aria-hidden="true" />{{ t('settings.savedBadge') }}
          </span>
        </div>
        <p class="mb-3 mt-1 text-xs text-flixer-muted">{{ t('settings.appearance.browseColumnsDescription') }}</p>
        <UiSelect
          :model-value="String(browseColumns)"
          :aria-label="t('settings.appearance.browseColumns')"
          :disabled="isLoading"
          :options="columnOptions"
          @update:model-value="onColumnsChange(Number($event))"
        />
      </div>

      <div class="rounded-xl border border-flixer-border/70 bg-flixer-surface/45 p-5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium text-white">{{ t('settings.appearance.defaultBrowseSort') }}</span>
          <span v-if="savedKey === 'defaultBrowseSort'" class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
            <Icon icon="lucide:check" class="size-3" aria-hidden="true" />{{ t('settings.savedBadge') }}
          </span>
        </div>
        <p class="mb-3 mt-1 text-xs text-flixer-muted">{{ t('settings.appearance.defaultBrowseSortDescription') }}</p>
        <UiSelect
          :model-value="defaultBrowseSort"
          :aria-label="t('settings.appearance.defaultBrowseSort')"
          :disabled="isLoading"
          :options="sortOptions"
          @update:model-value="onSortChange(String($event))"
        />
      </div>
    </div>

    <div class="overflow-hidden rounded-xl border border-flixer-border/70 bg-flixer-surface/45 divide-y divide-flixer-border/50">
      <SettingsSwitchRow
        :model-value="reduceMotion"
        icon="lucide:sparkles"
        :title="t('settings.appearance.reduceMotion')"
        :description="t('settings.appearance.reduceMotionDescription')"
        :disabled="isLoading"
        :saved="savedKey === 'reduceMotion'"
        @update:model-value="onReduceMotionChange"
      />
    </div>
  </section>
</template>
