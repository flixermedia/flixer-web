<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { Button } from '@ui-sdk/vue/button'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import UiCheckbox from '../ui/UiCheckbox.vue'

defineOptions({ modalGroup: 'default' })

const { close, confirm } = useModalContext<boolean>()
const { t } = useI18n()
const replaceTarget = ref(false)
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card w-full max-w-lg rounded border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header">
        <ModalTitle class="text-lg font-semibold">{{ t('admin.connections.transferDialogTitle') }}</ModalTitle>
        <ModalDescription class="mt-1 text-sm leading-6 text-flixer-muted">{{ t('admin.connections.transferDialogDescription') }}</ModalDescription>
      </header>

      <div class="mt-5 rounded border border-rose-400/30 bg-rose-400/5 p-4">
        <UiCheckbox
          v-model="replaceTarget"
          :label="t('admin.connections.replaceTarget')"
          :description="t('admin.connections.replaceTargetDescription')"
        />
      </div>

      <div class="flixer-modal-actions mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="button" class="flex h-11 items-center justify-center rounded border border-flixer-border px-6 text-sm font-semibold text-flixer-text transition hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent" @click="close()">{{ t('common.cancel') }}</Button>
        <Button type="button" :class="replaceTarget ? 'bg-rose-600 hover:bg-rose-500 focus-visible:outline-rose-300' : 'bg-flixer-primary hover:bg-flixer-primary/80 focus-visible:outline-flixer-accent'" class="flex h-11 items-center justify-center rounded px-6 text-sm font-semibold text-white transition focus-visible:outline-2 focus-visible:outline-offset-2" @click="confirm(replaceTarget)">{{ t(replaceTarget ? 'admin.connections.replaceAndTransfer' : 'admin.connections.transfer') }}</Button>
      </div>
    </ModalContent>
  </ModalRoot>
</template>
