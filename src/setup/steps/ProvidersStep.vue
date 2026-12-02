<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { Button } from '@ui-sdk/vue/button'
import { computed, inject, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { INDEXER_PROVIDERS, type IndexerProviderSetting, type IndexerSubtitleSetting } from '../../api'
import TextInput from '../../components/ui/TextInput.vue'
import AdvancedOptionsToggle from '../AdvancedOptionsToggle.vue'
import OptionCard from '../OptionCard.vue'
import ProviderSetupModal, { type ProviderSetupResult } from '../providers/ProviderSetupModal.vue'
import SetupNotice from '../SetupNotice.vue'
import StepFrame from '../StepFrame.vue'
import { WIZARD_KEY } from '../stepContract'
import { useSettingsLoader } from '../useSettingsLoader'

const { t } = useI18n()
const wizard = inject(WIZARD_KEY)!
const { fetchSettings, saveSettings } = useSettingsLoader()

const busy = ref(false)
const message = ref('')

const providers = reactive<Record<string, { enabled: boolean; apiKey: string; appId: string; hasKey: boolean }>>(
  Object.fromEntries(
    INDEXER_PROVIDERS.map((p) => [
      p.id,
      {
        enabled: p.id === 'lrclib' || p.id === 'unison' || p.id === 'theintrodb' || p.id === 'introdb' || p.id === 'musicbrainz' || p.id === 'audiodb',
        apiKey: p.id === 'audiodb' ? '123' : '',
        appId: '',
        hasKey: false,
      },
    ]),
  ),
)

const language = ref('en')
const subtitlesApiKey = ref('')
const subtitlesHasKey = ref(false)
const subtitlesUsername = ref('')
const subtitlesPassword = ref('')
const subtitlesHasPassword = ref(false)
const subtitlesLanguages = ref<string[]>([])
const subtitlesAutoFetch = ref(true)
const subtitlesEnabled = computed(() => Boolean(subtitlesApiKey.value.trim() || subtitlesHasKey.value))

const enabledCount = computed(() => {
  const count = INDEXER_PROVIDERS.filter((p) => providers[p.id].enabled).length
  return count + (subtitlesEnabled.value ? 1 : 0)
})

const totalCount = INDEXER_PROVIDERS.length + 1

const advancedCustomizedCount = computed(() => (language.value.trim() !== 'en' ? 1 : 0))

onMounted(async () => {
  const s = await fetchSettings()
  const stored = s.indexer_providers as Record<string, IndexerProviderSetting> | undefined
  for (const [id, item] of Object.entries(stored ?? {})) {
    if (providers[id]) {
      providers[id] = {
        enabled: Boolean(item.enabled),
        apiKey: id === 'audiodb' && !item.apiKey ? '123' : '',
        appId: item.appId ?? '',
        hasKey: Boolean(item.apiKey),
      }
    }
  }
  if (typeof s.indexer_language === 'string' && s.indexer_language) {
    language.value = s.indexer_language
  }
  const subs = s.indexer_subtitles as Partial<IndexerSubtitleSetting> | undefined
  if (subs) {
    if (subs.apiKey) subtitlesHasKey.value = true
    if (subs.username) subtitlesUsername.value = subs.username
    if (subs.password) subtitlesHasPassword.value = true
    if (Array.isArray(subs.languages)) subtitlesLanguages.value = subs.languages
    if (typeof subs.autoFetch === 'boolean') subtitlesAutoFetch.value = subs.autoFetch
  }
})

function buildProvidersPayload(): Record<string, IndexerProviderSetting> {
  const value: Record<string, IndexerProviderSetting> = {}
  for (const { id, keyed, optionalKey } of INDEXER_PROVIDERS) {
    const p = providers[id]
    const entry: IndexerProviderSetting = { enabled: p.enabled }
    if ((keyed || optionalKey) && p.apiKey.trim()) entry.apiKey = p.apiKey.trim()
    else if ((keyed || optionalKey) && p.hasKey) entry.apiKey = '********'
    if (id === 'lrclib' && p.appId.trim()) entry.appId = p.appId.trim()
    value[id] = entry
  }
  return value
}

async function persistProviders(): Promise<boolean> {
  message.value = ''
  const err = await saveSettings({
    indexer_language: language.value.trim() || 'en',
    indexer_providers: buildProvidersPayload(),
  })
  if (err) {
    message.value = err
    return false
  }
  for (const { id, keyed, optionalKey } of INDEXER_PROVIDERS) {
    if ((keyed || optionalKey) && providers[id].apiKey.trim()) {
      providers[id].hasKey = true
      providers[id].apiKey = ''
    }
  }
  return true
}

async function persistSubtitles(): Promise<boolean> {
  message.value = ''
  const err = await saveSettings({
    indexer_subtitles: {
      apiKey: subtitlesApiKey.value.trim() || (subtitlesHasKey.value ? '********' : ''),
      username: subtitlesUsername.value.trim(),
      password: subtitlesPassword.value || (subtitlesHasPassword.value ? '********' : ''),
      languages: subtitlesLanguages.value,
      autoFetch: subtitlesAutoFetch.value,
    },
  })
  if (err) {
    message.value = err
    return false
  }
  if (subtitlesApiKey.value.trim()) {
    subtitlesHasKey.value = true
    subtitlesApiKey.value = ''
  }
  if (subtitlesPassword.value) {
    subtitlesHasPassword.value = true
    subtitlesPassword.value = ''
  }
  return true
}

async function openProviderModal(provider: (typeof INDEXER_PROVIDERS)[number], persistImmediately = true): Promise<boolean> {
  const state = providers[provider.id]
  const result = await openModal<ProviderSetupResult>(ProviderSetupModal, {
    props: {
      providerId: provider.id,
      title: t(`admin.indexer.providerNames.${provider.id}`),
      keyed: provider.keyed,
      optionalKey: provider.optionalKey,
      hasKey: state.hasKey,
      initialApiKey: state.apiKey,
      initialAppId: state.appId,
    },
  }).catch(() => null)

  if (!result) return false
  state.apiKey = result.apiKey
  if (result.appId !== undefined) state.appId = result.appId
  if (persistImmediately) {
    state.enabled = true
    await persistProviders()
  }
  return true
}

async function handleToggle(provider: (typeof INDEXER_PROVIDERS)[number], nextValue: boolean): Promise<void> {
  const state = providers[provider.id]
  if (!nextValue) {
    state.enabled = false
    await persistProviders()
    return
  }
  if (!provider.keyed && !provider.optionalKey) {
    state.enabled = true
    await persistProviders()
    return
  }
  const saved = await openProviderModal(provider, false)
  if (saved) {
    state.enabled = true
    await persistProviders()
  }
}

async function openSubtitlesModal(): Promise<boolean> {
  const result = await openModal<ProviderSetupResult>(ProviderSetupModal, {
    props: {
      providerId: 'opensubtitles',
      title: t('setup.providers.subtitlesTitle'),
      keyed: true,
      optionalKey: false,
      hasKey: subtitlesHasKey.value,
      hasPassword: subtitlesHasPassword.value,
      initialApiKey: subtitlesApiKey.value,
      initialUsername: subtitlesUsername.value,
      initialPassword: subtitlesPassword.value,
      initialLanguages: subtitlesLanguages.value,
      initialAutoFetch: subtitlesAutoFetch.value,
    },
  }).catch(() => null)

  if (!result) return false
  subtitlesApiKey.value = result.apiKey
  if (result.username !== undefined) subtitlesUsername.value = result.username
  if (result.password !== undefined) subtitlesPassword.value = result.password
  if (result.languages !== undefined) subtitlesLanguages.value = result.languages
  if (result.autoFetch !== undefined) subtitlesAutoFetch.value = result.autoFetch
  await persistSubtitles()
  return true
}

async function handleSubtitlesToggle(nextValue: boolean): Promise<void> {
  if (!nextValue) {
    subtitlesApiKey.value = ''
    subtitlesHasKey.value = false
    subtitlesPassword.value = ''
    subtitlesHasPassword.value = false
    await persistSubtitles()
    return
  }
  await openSubtitlesModal()
}

async function enableAllFree(): Promise<void> {
  for (const p of INDEXER_PROVIDERS) {
    if (!p.keyed) {
      providers[p.id].enabled = true
    }
  }
  await persistProviders()
}

function hasSavedOrEnteredKey(id: string): boolean {
  const p = providers[id]
  return Boolean(p.apiKey.trim() || p.hasKey)
}

async function submit(): Promise<boolean> {
  busy.value = true
  message.value = ''
  try {
    if (!(await persistProviders())) return false
    if (subtitlesApiKey.value.trim() || subtitlesHasKey.value) {
      if (!(await persistSubtitles())) return false
    }
    wizard.progress.value.completedSteps = [...new Set([...wizard.progress.value.completedSteps, 'providers'])]
    return true
  } finally {
    busy.value = false
  }
}

defineExpose({ submit })
</script>

<template>
  <StepFrame :title="t('setup.providers.title')" :description="t('setup.providers.description')" optional>
    <!-- Summary & Quick Action Bar -->
    <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-flixer-border/80 bg-flixer-surface/60 px-4 py-3">
      <div class="flex items-center gap-2.5">
        <span class="flex size-8 items-center justify-center rounded-lg bg-flixer-primary/15 text-flixer-accent">
          <Icon icon="lucide:plug-zap" class="size-4" aria-hidden="true" />
        </span>
        <div>
          <p class="text-sm font-semibold text-flixer-text">{{ t('setup.providers.activeCount', { enabled: enabledCount, total: totalCount }) }}</p>
          <p class="text-xs text-flixer-muted">{{ t('setup.providers.activeHint') }}</p>
        </div>
      </div>
      <Button
        type="button"
        class="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-flixer-accent/40 bg-flixer-primary/15 px-3 text-xs font-semibold text-flixer-text transition hover:bg-flixer-primary/25"
        :disabled="busy"
        @click="enableAllFree"
      >
        <Icon icon="lucide:sparkles" class="size-3.5 shrink-0 text-flixer-accent" aria-hidden="true" />
        <span>{{ t('setup.providers.enableAllFree') }}</span>
      </Button>
    </div>

    <!-- All Metadata Providers -->
    <div class="grid gap-3 sm:grid-cols-2">
      <OptionCard
        v-for="provider in INDEXER_PROVIDERS"
        :key="provider.id"
        :model-value="providers[provider.id].enabled"
        :icon="provider.id === 'musicbrainz' || provider.id === 'lrclib' || provider.id === 'audiodb' || provider.id === 'discogs' ? 'lucide:music' : provider.id === 'theintrodb' || provider.id === 'introdb' || provider.id === 'unison' ? 'lucide:sparkles' : 'lucide:film'"
        :title="t(`admin.indexer.providerNames.${provider.id}`)"
        :description="provider.keyed ? t('setup.providers.keyRequiredDesc') : provider.optionalKey ? t('admin.indexer.optionalKeyDescription') : t('admin.indexer.noKeyNeeded')"
        :badge="provider.keyed ? t('admin.indexer.keyRequired') : t('setup.providers.freeBadge')"
        :disabled="busy"
        @update:model-value="(val) => void handleToggle(provider, val)"
      >
        <template v-if="provider.keyed || provider.optionalKey" #default>
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs" :class="hasSavedOrEnteredKey(provider.id) ? 'text-emerald-400' : 'text-flixer-muted'">
              {{ hasSavedOrEnteredKey(provider.id) ? t('setup.providers.keyConfigured') : t('setup.providers.noKeySet') }}
            </span>
            <Button
              type="button"
              class="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-flixer-border bg-flixer-surface/80 px-2.5 text-xs font-semibold text-flixer-text transition hover:border-flixer-accent/50"
              @click="void openProviderModal(provider)"
            >
              <Icon icon="lucide:key-round" class="size-3 shrink-0 text-flixer-accent" aria-hidden="true" />
              <span>{{ hasSavedOrEnteredKey(provider.id) ? t('setup.providers.editKey') : t('setup.providers.configure') }}</span>
            </Button>
          </div>
        </template>
      </OptionCard>
    </div>

    <!-- OpenSubtitles -->
    <OptionCard
      :model-value="subtitlesEnabled"
      icon="lucide:captions"
      :title="t('setup.providers.subtitlesTitle')"
      :description="t('setup.providers.subtitlesDesc')"
      :badge="t('admin.indexer.keyRequired')"
      :disabled="busy"
      @update:model-value="(val) => void handleSubtitlesToggle(val)"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs text-emerald-400">{{ t('setup.providers.keyConfigured') }}</span>
        <Button
          type="button"
          class="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-flixer-border bg-flixer-surface/80 px-2.5 text-xs font-semibold text-flixer-text transition hover:border-flixer-accent/50"
          @click="void openSubtitlesModal()"
        >
          <Icon icon="lucide:key-round" class="size-3 shrink-0 text-flixer-accent" aria-hidden="true" />
          <span>{{ t('setup.providers.editKey') }}</span>
        </Button>
      </div>
    </OptionCard>

    <!-- Metadata Language -->
    <AdvancedOptionsToggle :hint="t('admin.indexer.languageHint')" :customized-count="advancedCustomizedCount">
      <TextInput v-model.trim="language" name="flixer-indexer-language" :label="t('setup.libraries.language')" :hint="t('admin.indexer.languageHint')" placeholder="en" maxlength="10" autocomplete="off" :disabled="busy" />
    </AdvancedOptionsToggle>

    <SetupNotice v-if="message" kind="error">{{ message }}</SetupNotice>
  </StepFrame>
</template>
