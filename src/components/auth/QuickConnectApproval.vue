<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Input } from '@ui-sdk/vue/input'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import QrScanner from '../ui/QrScanner.vue'
import { parseLocalQuickSetupPairingUrl } from '../../platform/quickSetupPairing'
import { parseTvQuickConnectUrl } from './tvQuickConnectUrl'
import { useQuickConnectApproval } from './useQuickConnectApproval'

const props = withDefaults(defineProps<{ initialCode?: string; allowScanner?: boolean; startScanner?: boolean }>(), { initialCode: '', allowScanner: false, startScanner: false })
const { t } = useI18n()
const { userCode, isEnabled, isLoadingStatus, isSubmitting, decisionComplete, message, messageIsError, decide } = useQuickConnectApproval(props.initialCode, t)
const scanner = ref<InstanceType<typeof QrScanner> | null>(null)
const scanError = ref('')
const shouldStartScanner = ref(props.startScanner)

function scannerStarted() {
  scanError.value = ''
  shouldStartScanner.value = false
}

function handleScan(value: string) {
  const result = parseTvQuickConnectUrl(value)
  if (!result) {
    scanError.value = t('native.quickSetupInvalidLoginCode')
    return
  }
  if (isSubmitting.value || decisionComplete.value) return
  userCode.value = result.code
  message.value = ''
  messageIsError.value = false
}

function stopScanner() {
  scanner.value?.stopCamera()
}
</script>

<template>
  <p v-if="isLoadingStatus" class="mt-6 text-sm text-flixer-muted" role="status">{{ t('auth.quickConnectStarting') }}</p>
  <p v-else-if="isEnabled === false" class="mt-6 rounded border border-flixer-border px-4 py-3 text-sm text-flixer-muted" role="status">{{ t('auth.quickConnectDisabled') }}</p>
  <QrScanner
    v-if="allowScanner && isEnabled === true && !decisionComplete && !isSubmitting"
    ref="scanner"
    :start-label="t('native.quickSetupStartLoginScanner')"
    :start-automatically="shouldStartScanner"
    :ignore="(value) => !!parseLocalQuickSetupPairingUrl(value)"
    @start="scannerStarted"
    @scanned="handleScan"
  />
  <p v-if="scanError" class="mt-4 text-sm text-red-200" role="alert">{{ scanError }}</p>
  <form v-if="isEnabled === true" data-agent-hidden class="mt-6" @focusin="stopScanner" @pointerdown="stopScanner" @submit.prevent="decide('approve')">
    <label for="quick-connect-code" class="mb-2 block text-sm font-medium">{{ t('auth.quickConnectCodeLabel') }}</label>
    <Input
      id="quick-connect-code"
      v-model.trim="userCode"
      type="text"
      autocomplete="one-time-code"
      autocapitalize="characters"
      maxlength="9"
      :placeholder="t('auth.quickConnectCodePlaceholder')"
      class="h-12 w-full rounded border border-flixer-border bg-flixer-background px-4 font-mono text-lg tracking-[0.15em] text-flixer-text outline-none placeholder:text-flixer-muted/70 focus:border-flixer-accent disabled:opacity-60"
      :disabled="decisionComplete"
      required
    />
    <p class="mt-3 text-xs leading-5 text-flixer-muted">{{ t('auth.quickConnectSafetyNote') }}</p>
    <div class="mt-6 flex gap-3">
      <Button
        type="submit"
        class="h-auto flex-1 rounded border-0 bg-flixer-primary px-4 py-3 text-sm font-semibold whitespace-normal text-white transition hover:bg-flixer-primary/80 disabled:cursor-wait disabled:opacity-60"
        :disabled="isSubmitting || decisionComplete || !userCode.trim()"
      >
        {{ isSubmitting ? t('auth.quickConnectWorking') : t('auth.quickConnectApprove') }}
      </Button>
      <Button
        type="button"
        class="h-auto rounded border border-flixer-border bg-transparent px-4 py-3 text-sm font-semibold whitespace-normal text-flixer-text transition hover:bg-white/5 disabled:cursor-wait disabled:opacity-60"
        :disabled="isSubmitting || decisionComplete || !userCode.trim()"
        @click="void decide('deny')"
      >
        {{ t('auth.quickConnectDeny') }}
      </Button>
    </div>
  </form>

  <p
    v-if="message"
    class="mt-5 rounded border px-4 py-3 text-sm"
    :class="messageIsError ? 'border-red-400/30 bg-red-500/10 text-red-200' : 'border-flixer-accent/20 bg-flixer-primary/10 text-flixer-accent'"
    :role="messageIsError ? 'alert' : 'status'"
  >
    {{ message }}
  </p>
</template>
