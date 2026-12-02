<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import QRCode from 'qrcode'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { pollQuickConnect, startQuickConnect, type QuickConnectStartResult } from '../../api/auth'
import type { AuthResult } from 'flixer-api-client'
import { isNativeApp } from '../../platform/serverConnection'
import { catchError } from '../../utils/catchError'
import { tvQuickConnectUrl } from './tvQuickConnectUrl'

const emit = defineEmits<{
  authenticated: [result: AuthResult]
  back: []
}>()

const { t } = useI18n()
const request = ref<QuickConnectStartResult | null>(null)
const qrImage = ref('')
const isStarting = ref(true)
const errorMessage = ref('')
const terminalMessage = ref('')
let pollTimer: ReturnType<typeof setTimeout> | undefined
let stopped = false

onMounted(() => {
  void begin()
})

onBeforeUnmount(() => {
  stopped = true
  if (pollTimer) clearTimeout(pollTimer)
})

async function updateQr(active: QuickConnectStartResult) {
  const appUrl = active.appUrl || (!isNativeApp() ? window.location.origin : '')
  if (!appUrl) return
  try {
    const image = await QRCode.toDataURL(tvQuickConnectUrl(appUrl, active.userCode), { errorCorrectionLevel: 'M', margin: 4, width: 240 })
    if (!stopped) qrImage.value = image
  } catch (error) {
    console.error('[quick-connect] could not create QR code', error)
  }
}

async function begin() {
  const [error, result] = await catchError(startQuickConnect())
  if (stopped) return
  isStarting.value = false
  if (error) {
    console.error('[quick-connect] could not start sign-in', error)
    errorMessage.value = t('auth.quickConnectStartError')
    return
  }
  request.value = result
  void updateQr(result)
  void poll()
}

async function poll() {
  if (stopped || !request.value) return

  const [error, result] = await catchError(pollQuickConnect(request.value.requestId, request.value.pollToken))
  if (stopped) return
  if (error) {
    errorMessage.value = t('auth.quickConnectPollError')
    pollTimer = setTimeout(() => void poll(), 3_000)
    return
  }

  errorMessage.value = ''
  if (result.status === 'approved') {
    emit('authenticated', result.auth)
  } else if (result.status === 'denied') {
    terminalMessage.value = t('auth.quickConnectDenied')
  } else if (result.status === 'expired') {
    terminalMessage.value = t('auth.quickConnectExpired')
  } else {
    pollTimer = setTimeout(() => void poll(), 2_000)
  }
}
</script>

<template>
  <section class="w-full" aria-labelledby="quick-connect-title">
    <Button type="button" class="mb-6 block h-auto border-0 bg-transparent p-0 text-sm font-normal text-flixer-muted underline underline-offset-4 hover:bg-transparent hover:text-flixer-text" @click="emit('back')">
      {{ t('auth.quickConnectBack') }}
    </Button>
    <span class="text-[9px] font-bold tracking-[0.2em] text-flixer-accent">{{ t('auth.loginEyebrow') }}</span>
    <h1 id="quick-connect-title" class="mt-3 text-3xl font-semibold tracking-tight text-flixer-text sm:text-4xl">{{ t('auth.quickConnectTitle') }}</h1>
    <p class="mt-2 text-sm leading-6 text-flixer-muted">{{ t('auth.quickConnectInstructions') }}</p>

    <template v-if="isStarting || request">
      <div class="mt-6 rounded border border-flixer-accent/30 bg-flixer-primary/10 p-5 text-center">
        <p class="text-xs font-semibold uppercase tracking-widest text-flixer-muted">{{ t('auth.quickConnectCodeLabel') }}</p>
        <div v-if="isStarting" class="mt-3 flex h-9 items-center justify-center" aria-hidden="true">
          <span class="h-8 w-44 animate-pulse rounded bg-flixer-border/70"></span>
        </div>
        <p v-else class="mt-3 select-all font-mono text-3xl font-bold leading-9 tracking-[0.2em] text-flixer-text">{{ request!.userCode }}</p>
        <img v-if="qrImage && !terminalMessage" :src="qrImage" :alt="t('auth.tvQrAlt')" class="mx-auto mt-4 w-44 max-w-full rounded bg-white p-1" />
        <p class="mt-3 text-xs text-flixer-muted">{{ t('auth.quickConnectMenuAdvice') }}</p>
      </div>
      <p v-if="isStarting" class="mt-5 flex items-center gap-2.5 text-sm text-flixer-muted" role="status">
        <span class="size-3.5 shrink-0 animate-spin rounded-full border-2 border-flixer-muted/30 border-t-flixer-accent" aria-hidden="true"></span>
        <span>{{ t('auth.quickConnectStarting') }}</span>
      </p>
      <p v-else-if="terminalMessage" class="mt-5 rounded border border-flixer-border px-4 py-3 text-sm text-flixer-muted" role="status">{{ terminalMessage }}</p>
      <p v-else class="mt-5 text-sm text-flixer-muted" role="status">{{ t('auth.quickConnectWaiting') }}</p>
    </template>
    <p v-else class="mt-6 rounded border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">{{ errorMessage }}</p>
    <p v-if="errorMessage && request && !terminalMessage" class="mt-3 text-sm text-amber-200" role="status">{{ errorMessage }}</p>
  </section>
</template>
