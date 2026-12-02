<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { Input } from '@ui-sdk/vue/input'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listApiKeyScopes, updateApiKey, type ApiKeyInfo, type ApiKeyScopeDefinition, type ApiKeyScopePreset } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'
import ApiKeyScopeSelector from './ApiKeyScopeSelector.vue'

defineOptions({ modalGroup: 'default' })

const props = defineProps<{
  apiKey: ApiKeyInfo
}>()

const { close, confirm } = useModalContext<boolean>()
const { t, locale } = useI18n()

const name = ref(props.apiKey.name)
const scopes = ref<string[]>([...(props.apiKey.scopes ?? ['*'])])
const expiration = ref<'keep' | 'never' | '30d' | '90d' | '1y'>(props.apiKey.expiresAt ? 'keep' : 'never')
const availableScopes = ref<ApiKeyScopeDefinition[]>([])
const presets = ref<ApiKeyScopePreset[]>([])
const saving = ref(false)
const formError = ref('')

function resolveExpiresAt(): string | null | undefined {
  if (expiration.value === 'keep') return undefined
  if (expiration.value === 'never') return null
  const days = expiration.value === '30d' ? 30 : expiration.value === '90d' ? 90 : 365
  return new Date(Date.now() + days * 86_400_000).toISOString()
}

onMounted(async () => {
  const [err, catalog] = await catchError(listApiKeyScopes())
  if (!err && catalog) {
    availableScopes.value = catalog.scopes
    presets.value = catalog.presets
  }
})

async function save() {
  const trimmed = name.value.trim()
  if (!trimmed || saving.value) return
  if (scopes.value.length === 0) {
    formError.value = t('admin.devices.scopeRequired')
    return
  }
  saving.value = true
  formError.value = ''
  try {
    const [error] = await catchError(
      updateApiKey(props.apiKey.id, {
        name: trimmed,
        scopes: scopes.value,
        expiresAt: resolveExpiresAt(),
      }),
    )
    if (error) {
      formError.value = describeRequestError(error, t('admin.devices.updateError'))
      return
    }
    notify.success(t('admin.devices.updateSuccess'))
    confirm(true)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col rounded-xl border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header">
        <ModalTitle class="shrink-0 text-lg font-semibold">{{ t('admin.devices.editApiKeyTitle') }}</ModalTitle>
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">{{ t('admin.devices.editApiKeyDescription') }}</ModalDescription>
      </header>

      <form class="flixer-modal-form" @submit.prevent="save">
        <div class="flixer-modal-form-body gap-4">
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="flex flex-col gap-1.5 text-xs font-medium text-flixer-muted">
              {{ t('admin.devices.keyName') }}
              <Input
                v-model="name"
                type="text"
                maxlength="100"
                required
                class="h-10 rounded-lg border border-flixer-border/80 bg-flixer-background px-3 text-sm text-flixer-text outline-none transition focus:border-flixer-accent/60"
              />
            </label>
            <label class="flex flex-col gap-1.5 text-xs font-medium text-flixer-muted">
              {{ t('admin.devices.expiration') }}
              <UiSelect
                v-model="expiration"
                :options="[
                  ...(props.apiKey.expiresAt ? [{ value: 'keep', label: t('admin.devices.keepExistingExpiration', { date: new Date(props.apiKey.expiresAt).toLocaleDateString(locale, { dateStyle: 'medium' }) }) }] : []),
                  { value: 'never', label: t('admin.devices.neverExpires') },
                  { value: '30d', label: t('admin.devices.expiresIn30d') },
                  { value: '90d', label: t('admin.devices.expiresIn90d') },
                  { value: '1y', label: t('admin.devices.expiresIn1y') },
                ]"
              />
            </label>
          </div>

          <ApiKeyScopeSelector
            v-if="availableScopes.length"
            v-model="scopes"
            :scopes="availableScopes"
            :presets="presets"
            :disabled="saving"
          />

          <p v-if="formError" role="alert" class="text-sm text-red-300">{{ formError }}</p>
        </div>
        <div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          <UiButton type="button" variant="outline" size="lg" :disabled="saving" @click="close()">{{ t('common.cancel') }}</UiButton>
          <UiButton type="submit" variant="primary" size="lg" :disabled="saving || !name.trim() || scopes.length === 0">{{ t('admin.devices.saveKey') }}</UiButton>
        </div>
      </form>
    </ModalContent>
  </ModalRoot>
</template>
