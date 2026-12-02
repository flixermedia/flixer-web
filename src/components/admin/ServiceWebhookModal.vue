<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, openModal, useModalContext } from '@kolirt/vue-modal'
import { Input } from '@ui-sdk/vue/input'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { rotateRequestWebhookCredentials, type RequestServiceView, type RequestWebhookCredentials } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import { copyToClipboard } from '../../utils/clipboard'
import ConfirmModal from '../ui/ConfirmModal.vue'
import UiButton from '../ui/UiButton.vue'

defineOptions({ modalGroup: 'default' })

const props = defineProps<{
  service: RequestServiceView
  webhookUrl: string
  credentials: RequestWebhookCredentials
}>()

const { confirm } = useModalContext<RequestWebhookCredentials>()
const { t } = useI18n()

const creds = ref<RequestWebhookCredentials>({ ...props.credentials })
const rotating = ref(false)

async function copyValue(value: string) {
  const ok = await copyToClipboard(value)
  if (!ok) notify.error(t('admin.requests.webhookCopyFailed'))
  else notify.success(t('admin.requests.webhookCopied'))
}

async function rotate() {
  const confirmed = await openModal<boolean>(ConfirmModal, {
    props: { message: t('admin.requests.confirmRotateWebhook'), confirmLabel: t('admin.requests.rotateWebhook'), danger: true },
  }).catch(() => false)
  if (!confirmed) return
  rotating.value = true
  const [error, next] = await catchError(rotateRequestWebhookCredentials())
  rotating.value = false
  if (error) {
    notify.error(describeRequestError(error, t('admin.requests.saveError')))
  } else {
    creds.value = next
    notify.success(t('admin.requests.webhookRotated'))
  }
}
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col rounded-xl border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header">
        <ModalTitle class="shrink-0 text-lg font-semibold">{{ props.service.name }} · {{ t('admin.requests.webhookTitle') }}</ModalTitle>
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">{{ t('admin.requests.webhookHint') }}</ModalDescription>
      </header>

      <div class="flixer-modal-form">
        <div class="flixer-modal-form-body gap-4">
          <div class="space-y-3 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <label class="block text-xs font-medium text-flixer-muted">
              {{ t('admin.requests.webhookUrl') }}
              <div class="mt-1.5 flex items-center gap-2">
                <Input :model-value="props.webhookUrl" readonly autocomplete="off" class="h-10 min-w-0 flex-1 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 font-mono text-xs text-flixer-text" />
                <UiButton type="button" variant="secondary" size="sm" @click="copyValue(props.webhookUrl)">{{ t('admin.requests.copyWebhookUrl') }}</UiButton>
              </div>
            </label>
            <div class="grid gap-3 sm:grid-cols-2">
              <label class="block text-xs font-medium text-flixer-muted">
                {{ t('admin.requests.webhookUsername') }}
                <Input :model-value="creds.username" readonly autocomplete="off" class="mt-1.5 h-10 w-full rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 font-mono text-xs text-flixer-text" />
              </label>
              <label class="block text-xs font-medium text-flixer-muted">
                {{ t('admin.requests.webhookPassword') }}
                <Input :model-value="creds.password" readonly autocomplete="off" class="mt-1.5 h-10 w-full rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 font-mono text-xs text-flixer-text" />
              </label>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/20 bg-amber-300/[0.05] p-3.5">
            <p class="min-w-0 flex-1 text-xs leading-5 text-amber-100/80">{{ t('admin.requests.webhookSecurity') }}</p>
            <UiButton type="button" variant="outline" size="xs" :disabled="rotating" @click="rotate">{{ t('admin.requests.rotateWebhook') }}</UiButton>
          </div>
        </div>

        <div class="flixer-modal-actions flex justify-end">
          <UiButton type="button" variant="primary" size="lg" @click="confirm(creds)">{{ t('common.close') }}</UiButton>
        </div>
      </div>
    </ModalContent>
  </ModalRoot>
</template>
