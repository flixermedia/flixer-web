<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { Input } from '@ui-sdk/vue/input'
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { INDEXER_PROVIDERS, listSettings, updateSetting, type IndexerProviderSetting } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import ProviderSetupModal, { type ProviderSetupResult } from '../../setup/providers/ProviderSetupModal.vue'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'
import StatusPill from './StatusPill.vue'

const { t } = useI18n()

// The server returns this placeholder for a saved key; sending it back keeps the stored key.
const providers = reactive<Record<string, { enabled: boolean; apiKey: string; appId: string; hasKey: boolean }>>(
  Object.fromEntries(
    INDEXER_PROVIDERS.map((provider) => [
      provider.id,
      {
        enabled: provider.id === 'lrclib' || provider.id === 'unison' || provider.id === 'theintrodb' || provider.id === 'introdb',
        apiKey: '',
        appId: '',
        hasKey: false,
      },
    ]),
  ),
)
const language = ref('en')
const loading = ref(true)
const saving = ref(false)
const error = ref('')

const enabledCount = computed(() => INDEXER_PROVIDERS.filter((provider) => providers[provider.id]?.enabled).length)

async function load() {
  try {
    const [requestError, settings] = await catchError(listSettings())
    if (requestError) {
      error.value = describeRequestError(requestError, t('admin.indexer.providersError'))
    } else {
      const stored = settings.find((setting) => setting.key === 'indexer_providers')?.value as Record<string, IndexerProviderSetting> | undefined
      for (const [id, provider] of Object.entries(stored ?? {})) {
        if (providers[id]) {
          providers[id] = {
            enabled: provider.enabled,
            apiKey: '',
            appId: provider.appId ?? '',
            hasKey: Boolean(provider.apiKey),
          }
        }
      }
      if (!stored?.unison) providers.unison.enabled = providers.lrclib.enabled
      const lang = settings.find((setting) => setting.key === 'indexer_language')?.value
      if (typeof lang === 'string') language.value = lang
      error.value = ''
    }
  } finally {
    loading.value = false
  }
}

async function save() {
  saving.value = true
  try {
    const value: Record<string, IndexerProviderSetting> = {}
    for (const { id, keyed, optionalKey } of INDEXER_PROVIDERS) {
      const provider = providers[id]
      const entry: IndexerProviderSetting = { enabled: provider.enabled }
      // An empty box leaves a saved key untouched; a typed key replaces it.
      if ((keyed || optionalKey) && provider.apiKey.trim()) entry.apiKey = provider.apiKey.trim()
      else if ((keyed || optionalKey) && provider.hasKey) entry.apiKey = '********'
      if (id === 'lrclib' && provider.appId.trim()) entry.appId = provider.appId.trim()
      value[id] = entry
    }
    const [languageError] = await catchError(updateSetting('indexer_language', language.value.trim()))
    if (languageError) {
      notify.error(describeRequestError(languageError, t('admin.indexer.providersError')))
      return
    }
    const [providersError] = await catchError(updateSetting('indexer_providers', value))
    if (providersError) {
      notify.error(describeRequestError(providersError, t('admin.indexer.providersError')))
      return
    }
    notify.success(t('admin.indexer.providersSaved'))
    await load()
  } finally {
    saving.value = false
  }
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
    await save()
  }
  return true
}

async function handleToggle(provider: (typeof INDEXER_PROVIDERS)[number], nextValue: boolean): Promise<void> {
  const state = providers[provider.id]
  if (!nextValue) {
    state.enabled = false
    await save()
    return
  }
  if (!provider.keyed && !provider.optionalKey) {
    state.enabled = true
    await save()
    return
  }
  const saved = await openProviderModal(provider, false)
  if (saved) {
    state.enabled = true
    await save()
  }
}

onMounted(load)
</script>

<template>
  <AdminSection :title="t('admin.indexer.providersTitle')" :description="t('admin.indexer.providersDescription')" icon="lucide:database">
    <template #actions>
      <StatusPill tone="accent">{{ enabledCount }} / {{ INDEXER_PROVIDERS.length }}</StatusPill>
      <UiButton type="button" variant="primary" size="xs" :disabled="saving || loading" @click="save">
        {{ t('admin.indexer.saveProviders') }}
      </UiButton>
    </template>

    <p v-if="error" role="alert" class="mb-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ error }}</p>

    <div class="grid gap-3 lg:grid-cols-2">
      <article
        v-for="provider in INDEXER_PROVIDERS"
        :key="provider.id"
        class="rounded-xl border p-4 transition"
        :class="providers[provider.id].enabled ? 'border-flixer-accent/40 bg-flixer-background/60' : 'border-flixer-border/70 bg-flixer-background/30'"
      >
        <AdminToggle
          :model-value="providers[provider.id].enabled"
          :label="t(`admin.indexer.providerNames.${provider.id}`)"
          :description="provider.keyed ? undefined : provider.optionalKey ? t('admin.indexer.optionalKeyDescription') : t('admin.indexer.noKeyNeeded')"
          :badge="provider.keyed ? t('admin.indexer.keyRequired') : undefined"
          @update:model-value="handleToggle(provider, $event)"
        />

        <div v-if="(provider.keyed || provider.optionalKey) && providers[provider.id].enabled" class="mt-3 flex items-center justify-between gap-2 border-t border-flixer-border/40 pt-3">
          <p v-if="providers[provider.id].hasKey" class="text-xs text-emerald-300/90">{{ t('admin.indexer.keyStored') }}</p>
          <p v-else-if="provider.keyed" class="text-xs text-amber-300">{{ t('admin.indexer.needsKey') }}</p>
          <p v-else class="text-xs text-flixer-muted">{{ t('admin.indexer.optionalKeyDescription') }}</p>
          <UiButton type="button" variant="secondary" size="xs" :disabled="saving || loading" @click="openProviderModal(provider)">
            {{ t('common.configure', 'Configure') }}
          </UiButton>
        </div>
      </article>
    </div>

    <div class="mt-4 flex flex-wrap items-end justify-between gap-4 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
      <div class="min-w-0 flex-1">
        <label class="block text-xs font-medium text-flixer-muted">
          {{ t('admin.indexer.language') }}
          <Input v-model="language" maxlength="10" class="mt-1.5 h-10 w-36 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 font-mono text-sm text-flixer-text outline-none transition focus:border-flixer-accent/60" />
        </label>
        <p class="mt-1.5 text-xs text-flixer-muted">{{ t('admin.indexer.languageHint') }}</p>
      </div>
      <UiButton type="button" variant="primary" size="sm" :disabled="saving || loading" @click="save">
        {{ t('admin.indexer.saveProviders') }}
      </UiButton>
    </div>
  </AdminSection>
</template>
