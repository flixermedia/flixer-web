<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Input } from '@ui-sdk/vue/input'
import { onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { INDEXER_PROVIDERS, listSettings, updateSetting, type IndexerProviderSetting } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiPasswordInput from '../ui/UiPasswordInput.vue'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'

const { t } = useI18n()

// The server returns this placeholder for a saved key; sending it back keeps the stored key.
const providers = reactive<Record<string, { enabled: boolean; apiKey: string; appId: string; hasKey: boolean }>>(Object.fromEntries(INDEXER_PROVIDERS.map((provider) => [provider.id, { enabled: provider.id === 'lrclib' || provider.id === 'unison' || provider.id === 'theintrodb' || provider.id === 'introdb', apiKey: '', appId: '', hasKey: false }])))
const language = ref('en')
const loading = ref(true)
const saving = ref(false)
const error = ref('')

const inputClass = 'mt-1 w-full h-11 rounded border border-flixer-border bg-flixer-surface/50 px-3.5 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60'

async function load() {
  try {
    const [requestError, settings] = await catchError(listSettings())
    if (requestError) {
      error.value = describeRequestError(requestError, t('admin.indexer.providersError'))
    } else {
      const stored = settings.find((setting) => setting.key === 'indexer_providers')?.value as Record<string, IndexerProviderSetting> | undefined
      for (const [id, provider] of Object.entries(stored ?? {})) {
        if (providers[id]) providers[id] = { enabled: provider.enabled, apiKey: '', appId: provider.appId ?? '', hasKey: Boolean(provider.apiKey) }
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

onMounted(load)
</script>

<template>
  <AdminSection :title="t('admin.indexer.providersTitle')" :description="t('admin.indexer.providersDescription')">
    <p v-if="error" role="alert" class="mb-4 text-sm text-red-300">{{ error }}</p>

    <ul class="divide-y divide-flixer-border overflow-hidden rounded border border-flixer-border bg-flixer-background/40">
      <li v-for="provider in INDEXER_PROVIDERS" :key="provider.id" class="px-4 py-1">
        <AdminToggle v-model="providers[provider.id].enabled" :label="t(`admin.indexer.providerNames.${provider.id}`)" :description="provider.keyed ? undefined : provider.optionalKey ? t('admin.indexer.optionalKeyDescription') : t('admin.indexer.noKeyNeeded')" :badge="provider.keyed ? t('admin.indexer.keyRequired') : undefined" />
        <div v-if="(provider.keyed || provider.optionalKey) && providers[provider.id].enabled" class="pb-3">
          <label v-if="provider.id === 'lrclib'" class="block text-xs text-flixer-muted">
            App ID
            <Input v-model="providers[provider.id].appId" autocomplete="off" aria-label="LRCLIB App ID" placeholder="LRCLIB App ID" :class="inputClass" />
          </label>
          <UiPasswordInput v-model="providers[provider.id].apiKey" auto-complete="off" :aria-label="`${t(`admin.indexer.providerNames.${provider.id}`)} ${t('admin.indexer.apiKey')}`" :placeholder="providers[provider.id].hasKey ? '••••••••' : t('admin.indexer.apiKeyPlaceholder')" class="mt-1" />
          <p v-if="providers[provider.id].hasKey" class="mt-1.5 text-xs text-flixer-muted">{{ t('admin.indexer.keyStored') }}</p>
          <p v-else-if="provider.keyed" class="mt-1.5 text-xs text-amber-300">{{ t('admin.indexer.needsKey') }}</p>
        </div>
      </li>
    </ul>

    <div class="mt-5 flex flex-wrap items-end justify-between gap-4">
      <label class="block w-40 text-xs text-flixer-muted">
        {{ t('admin.indexer.language') }}
        <Input v-model="language" maxlength="10" :class="inputClass" />
      </label>
      <Button type="button" :disabled="saving || loading" class="rounded bg-flixer-primary px-5 py-2 text-sm font-semibold text-white transition hover:bg-flixer-primary/80 disabled:opacity-50" @click="save">{{ t('admin.indexer.saveProviders') }}</Button>
    </div>
    <p class="mt-2 text-xs text-flixer-muted">{{ t('admin.indexer.languageHint') }}</p>
  </AdminSection>
</template>
