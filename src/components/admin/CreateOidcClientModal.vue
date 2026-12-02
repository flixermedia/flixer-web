<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { Input } from '@ui-sdk/vue/input'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { createOidcClient, type OidcClient } from '../../api/oidc'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import { copyToClipboard } from '../../utils/clipboard'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'
import UiTextarea from '../ui/UiTextarea.vue'

defineOptions({ modalGroup: 'default' })

const { close, confirm } = useModalContext<boolean>()
const { t } = useI18n()

const name = ref('')
const redirects = ref('')
const type = ref<'public' | 'confidential'>('confidential')
const busy = ref(false)
const formError = ref('')
const created = ref<(OidcClient & { secret?: string }) | null>(null)

async function create() {
  if (busy.value) return
  busy.value = true
  formError.value = ''
  const [failure, result] = await catchError(
    createOidcClient({
      name: name.value,
      redirectUris: redirects.value.split('\n').map((value) => value.trim()).filter(Boolean),
      type: type.value,
    }),
  )
  busy.value = false
  if (failure) {
    formError.value = describeRequestError(failure, t('oidc.admin.createError'))
    return
  }
  created.value = result
}

async function copySecret() {
  if (!created.value?.secret) return
  const ok = await copyToClipboard(created.value.secret)
  if (ok) notify.success(t('admin.devices.copied'))
  else notify.error(t('admin.devices.copyError'))
}
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col rounded-xl border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header">
        <ModalTitle class="shrink-0 text-lg font-semibold">{{ t('oidc.admin.newClient') }}</ModalTitle>
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">{{ t('oidc.admin.redirectHint') }}</ModalDescription>
      </header>

      <div v-if="created" class="flixer-modal-form mt-5">
        <div class="rounded-xl border border-flixer-accent/40 bg-flixer-primary/10 p-4 text-sm">
          <p class="font-semibold">{{ t('oidc.admin.created') }}</p>
          <p class="mt-2 break-all text-xs text-flixer-muted">
            {{ t('oidc.admin.clientId') }}:
            <code class="ml-1 font-mono text-flixer-text">{{ created.id }}</code>
          </p>
          <template v-if="created.secret">
            <p class="mt-3 text-xs text-amber-200/90">{{ t('oidc.admin.secretWarning') }}</p>
            <code class="mt-1.5 block break-all rounded-lg border border-flixer-border/70 bg-flixer-background px-3 py-2.5 font-mono text-xs text-flixer-text">{{ created.secret }}</code>
          </template>
        </div>
        <div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          <UiButton v-if="created.secret" type="button" variant="outline" size="lg" @click="copySecret">{{ t('admin.devices.copy') }}</UiButton>
          <UiButton type="button" variant="primary" size="lg" @click="confirm(true)">{{ t('common.close') }}</UiButton>
        </div>
      </div>

      <form v-else class="flixer-modal-form mt-5" @submit.prevent="create">
        <div class="flixer-modal-form-body gap-4">
          <label class="flex flex-col gap-1.5 text-xs font-medium text-flixer-muted">
            {{ t('oidc.admin.name') }}
            <Input
              v-model="name"
              required
              maxlength="100"
              class="h-10 rounded-lg border border-flixer-border/80 bg-flixer-background px-3 text-sm text-flixer-text outline-none transition focus:border-flixer-accent/60"
            />
          </label>
          <UiTextarea v-model="redirects" :label="t('oidc.admin.redirectUris')" required rows="3" />
          <label class="flex flex-col gap-1.5 text-xs font-medium text-flixer-muted">
            {{ t('oidc.admin.type') }}
            <UiSelect
              v-model="type"
              class="w-full"
              :options="[
                { value: 'confidential', label: t('oidc.admin.confidential') },
                { value: 'public', label: t('oidc.admin.public') },
              ]"
            />
          </label>
          <p v-if="formError" role="alert" class="text-sm text-red-300">{{ formError }}</p>
        </div>
        <div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          <UiButton type="button" variant="outline" size="lg" :disabled="busy" @click="close()">{{ t('common.cancel') }}</UiButton>
          <UiButton type="submit" variant="primary" size="lg" :disabled="busy">{{ t('oidc.admin.create') }}</UiButton>
        </div>
      </form>
    </ModalContent>
  </ModalRoot>
</template>
