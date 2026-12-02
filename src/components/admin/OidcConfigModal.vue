<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { Input } from '@ui-sdk/vue/input'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { updateOidcConfiguration } from '../../api/oidc'
import { confirmAction } from '../../composables/confirm'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'

defineOptions({ modalGroup: 'default' })

const props = defineProps<{
  publicUrl: string
  configuredUrl: string
}>()

const { close, confirm } = useModalContext<{ publicUrl: string; issuer: string }>()
const { t } = useI18n()

const url = ref(props.publicUrl)
const saving = ref(false)
const formError = ref('')

async function save() {
  if (saving.value) return
  if (props.configuredUrl && url.value !== props.configuredUrl && !(await confirmAction(t('oidc.admin.confirmUrlChange'), { danger: true }))) {
    return
  }
  saving.value = true
  formError.value = ''
  const [failure, result] = await catchError(updateOidcConfiguration(url.value.trim()))
  saving.value = false
  if (failure) {
    formError.value = describeRequestError(failure, t('oidc.admin.configurationError'))
    return
  }
  notify.success(t('oidc.admin.configurationSaved'))
  confirm({ publicUrl: result.publicUrl, issuer: result.issuer })
}
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col rounded-xl border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header">
        <ModalTitle class="shrink-0 text-lg font-semibold">{{ t('oidc.admin.providerSettingsTitle') }}</ModalTitle>
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">{{ t('oidc.admin.publicUrlHint') }}</ModalDescription>
      </header>

      <form class="flixer-modal-form mt-5" @submit.prevent="save">
        <div class="flixer-modal-form-body gap-4">
          <label class="flex flex-col gap-1.5 text-xs font-medium text-flixer-muted">
            {{ t('oidc.admin.publicUrl') }}
            <Input
              v-model="url"
              type="url"
              required
              maxlength="2048"
              class="h-10 rounded-lg border border-flixer-border/80 bg-flixer-background px-3 text-sm text-flixer-text outline-none transition focus:border-flixer-accent/60"
            />
          </label>
          <p v-if="formError" role="alert" class="text-sm text-red-300">{{ formError }}</p>
        </div>
        <div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          <UiButton type="button" variant="outline" size="lg" :disabled="saving" @click="close()">{{ t('common.cancel') }}</UiButton>
          <UiButton type="submit" variant="primary" size="lg" :disabled="saving">{{ t('common.save') }}</UiButton>
        </div>
      </form>
    </ModalContent>
  </ModalRoot>
</template>
