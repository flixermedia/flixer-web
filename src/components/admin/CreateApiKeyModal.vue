<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { Input } from '@ui-sdk/vue/input'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { createApiKey, listApiKeyScopes, type ApiKeyScopeDefinition, type ApiKeyScopePreset, type CreatedApiKey } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import { copyToClipboard } from '../../utils/clipboard'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'
import ApiKeyScopeSelector from './ApiKeyScopeSelector.vue'

defineOptions({ modalGroup: 'default' })

const { close, confirm } = useModalContext<boolean>()
const { t } = useI18n()

const name = ref('')
const scopes = ref<string[]>(['*'])
const expiration = ref<'never' | '30d' | '90d' | '1y'>('never')
const availableScopes = ref<ApiKeyScopeDefinition[]>([])
const presets = ref<ApiKeyScopePreset[]>([])
const creating = ref(false)
const formError = ref('')
const createdKey = ref<CreatedApiKey | null>(null)

function resolveExpiresAt(): string | null {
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

async function create() {
  const trimmed = name.value.trim()
  if (!trimmed || creating.value) return
  if (scopes.value.length === 0) {
    formError.value = t('admin.devices.scopeRequired')
    return
  }
  creating.value = true
  formError.value = ''
  try {
    const [error, key] = await catchError(
      createApiKey({
        name: trimmed,
        scopes: scopes.value,
        expiresAt: resolveExpiresAt(),
      }),
    )
    if (error) {
      formError.value = describeRequestError(error, t('admin.devices.createError'))
    } else {
      createdKey.value = key
    }
  } finally {
    creating.value = false
  }
}

async function copySecret() {
  if (!createdKey.value) return
  const ok = await copyToClipboard(createdKey.value.secret)
  if (ok) notify.success(t('admin.devices.copied'))
  else notify.error(t('admin.devices.copyError'))
}
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col rounded-xl border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header">
        <ModalTitle class="shrink-0 text-lg font-semibold">{{ t('admin.devices.newApiKey') }}</ModalTitle>
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">{{ t('admin.devices.apiKeysDescription') }}</ModalDescription>
      </header>

      <div v-if="createdKey" class="flixer-modal-form">
        <div class="flixer-modal-form-body gap-4">
          <div role="status" class="rounded-xl border border-flixer-accent/40 bg-flixer-primary/10 p-4">
            <p class="text-sm font-semibold">{{ t('admin.devices.keyCreatedTitle', { name: createdKey.name }) }}</p>
            <p class="mt-1 text-xs text-flixer-muted">{{ t('admin.devices.keyCreatedWarning') }}</p>
            <code class="mt-3 block break-all rounded-lg border border-flixer-border/70 bg-flixer-background px-3 py-2.5 font-mono text-xs text-flixer-text">{{ createdKey.secret }}</code>
          </div>
        </div>
        <div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          <UiButton type="button" variant="outline" size="lg" @click="copySecret">{{ t('admin.devices.copy') }}</UiButton>
          <UiButton type="button" variant="primary" size="lg" @click="confirm(true)">{{ t('admin.devices.done') }}</UiButton>
        </div>
      </div>

      <form v-else class="flixer-modal-form" @submit.prevent="create">
        <div class="flixer-modal-form-body gap-4">
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="flex flex-col gap-1.5 text-xs font-medium text-flixer-muted">
              {{ t('admin.devices.keyName') }}
              <Input
                v-model="name"
                type="text"
                maxlength="100"
                required
                :placeholder="t('admin.devices.keyNamePlaceholder')"
                class="h-10 rounded-lg border border-flixer-border/80 bg-flixer-background px-3 text-sm text-flixer-text outline-none transition focus:border-flixer-accent/60"
              />
            </label>
            <label class="flex flex-col gap-1.5 text-xs font-medium text-flixer-muted">
              {{ t('admin.devices.expiration') }}
              <UiSelect
                v-model="expiration"
                :options="[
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
            :disabled="creating"
          />

          <p v-if="formError" role="alert" class="text-sm text-red-300">{{ formError }}</p>
        </div>
        <div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          <UiButton type="button" variant="outline" size="lg" :disabled="creating" @click="close()">{{ t('common.cancel') }}</UiButton>
          <UiButton type="submit" variant="primary" size="lg" :disabled="creating || !name.trim() || scopes.length === 0">{{ t('admin.devices.createKey') }}</UiButton>
        </div>
      </form>
    </ModalContent>
  </ModalRoot>
</template>
