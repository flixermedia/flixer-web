<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
defineProps<{
  email: string
}>()

const emit = defineEmits<{ back: [] }>()
</script>

<template>
  <div class="w-full">
    <span class="text-[9px] font-bold tracking-[0.2em] text-flixer-accent">{{ t('auth.oneLastStep') }}</span>
    <h1 class="mt-3 text-3xl font-semibold tracking-tight text-flixer-text sm:text-4xl">
      {{ t('auth.checkYourEmail') }}
      <span class="text-flixer-accent">.</span>
    </h1>
    <p class="mt-2 text-sm leading-6 text-flixer-muted">
      {{ t('auth.verificationEmailSent', { email }) }}
    </p>
    <p class="mt-4 text-xs text-flixer-muted">{{ t('auth.cantFindEmail') }}</p>

    <Button class="mt-8 flex h-12 w-full items-center justify-center rounded border-0 bg-gradient-to-r from-flixer-primary to-flixer-secondary text-sm font-semibold text-white shadow-lg shadow-flixer-primary/20 transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent" type="button" @click="emit('back')">{{ t('auth.goToSignIn') }}</Button>
  </div>
</template>
