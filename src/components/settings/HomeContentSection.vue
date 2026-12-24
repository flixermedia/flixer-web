<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getPreferences, updatePreferences } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import SettingsSwitchRow from './SettingsSwitchRow.vue'

const { t } = useI18n()
const showHomePopular = ref(true)
const showHomeRecommended = ref(true)
const showHomeRecent = ref(true)
const defaultHideWatched = ref(false)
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

async function load() {
  const [error, prefs] = await catchError(getPreferences())
  if (error) {
    notify.error(describeRequestError(error, t('settings.homeContent.loadFailed')))
    return
  }
  const p = prefs as unknown as Record<string, unknown>
  showHomePopular.value = p.showHomePopular !== false
  showHomeRecommended.value = p.showHomeRecommended !== false
  showHomeRecent.value = p.showHomeRecent !== false
  defaultHideWatched.value = p.defaultHideWatched === true
}

async function toggle(key: 'showHomePopular' | 'showHomeRecommended' | 'showHomeRecent' | 'defaultHideWatched', value: boolean) {
  const refs = { showHomePopular, showHomeRecommended, showHomeRecent, defaultHideWatched }
  const previous = refs[key].value
  refs[key].value = value
  const [error] = await catchError(updatePreferences({ [key]: value } as never))
  if (error) {
    refs[key].value = previous
    notify.error(describeRequestError(error, t('settings.homeContent.saveFailed')))
    return
  }
  markSaved(key)
}

onMounted(() => {
  void load().finally(() => {
    isLoading.value = false
  })
})
</script>

<template>
  <section aria-labelledby="home-content-heading" class="space-y-6">
    <div>
      <h2 id="home-content-heading" class="text-lg font-semibold text-white">{{ t('settings.homeContent.title') }}</h2>
      <p class="mt-1 text-sm text-flixer-muted">{{ t('settings.homeContent.description') }}</p>
    </div>

    <div class="overflow-hidden rounded-xl border border-flixer-border/70 bg-flixer-surface/45 divide-y divide-flixer-border/50">
      <SettingsSwitchRow
        :model-value="showHomePopular"
        icon="lucide:flame"
        :title="t('settings.homeContent.showPopular')"
        :description="t('settings.homeContent.showPopularDescription')"
        :disabled="isLoading"
        :saved="savedKey === 'showHomePopular'"
        @update:model-value="toggle('showHomePopular', $event)"
      />
      <SettingsSwitchRow
        :model-value="showHomeRecommended"
        icon="lucide:sparkles"
        :title="t('settings.homeContent.showRecommended')"
        :description="t('settings.homeContent.showRecommendedDescription')"
        :disabled="isLoading"
        :saved="savedKey === 'showHomeRecommended'"
        @update:model-value="toggle('showHomeRecommended', $event)"
      />
      <SettingsSwitchRow
        :model-value="showHomeRecent"
        icon="lucide:clock"
        :title="t('settings.homeContent.showRecent')"
        :description="t('settings.homeContent.showRecentDescription')"
        :disabled="isLoading"
        :saved="savedKey === 'showHomeRecent'"
        @update:model-value="toggle('showHomeRecent', $event)"
      />
      <SettingsSwitchRow
        :model-value="defaultHideWatched"
        icon="lucide:eye-off"
        :title="t('settings.homeContent.defaultHideWatched')"
        :description="t('settings.homeContent.defaultHideWatchedDescription')"
        :disabled="isLoading"
        :saved="savedKey === 'defaultHideWatched'"
        @update:model-value="toggle('defaultHideWatched', $event)"
      />
    </div>
  </section>
</template>
