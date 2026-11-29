<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Input } from '@ui-sdk/vue/input'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePayments } from '../../composables/usePayments'
import AuthField from './AuthField.vue'

defineProps<{
  isSubmitting: boolean
  registrationEnabled: boolean | null
  registrationStatusError: string
  hideModeSwitch?: boolean
}>()

const { t } = useI18n()

const emit = defineEmits<{
  submit: [credentials: { username: string; password: string; email: string; displayName: string }]
  switchMode: []
}>()

const username = ref('')
const displayName = ref('')
const email = ref('')
const password = ref('')
const isPasswordVisible = ref(false)
const passwordStrength = computed(() => {
  if (!password.value) {
    return { label: t('auth.passwordNotEntered'), level: 'empty', value: 0 }
  }

  const characterTypes = [/[a-z]/.test(password.value), /[A-Z]/.test(password.value), /\d/.test(password.value), /[^a-zA-Z0-9]/.test(password.value)].filter(Boolean).length
  const score = Number(password.value.length >= 8) + Number(password.value.length >= 12) + Number(password.value.length >= 16) + Number(characterTypes >= 2) + Number(characterTypes >= 3) + Number(characterTypes >= 4)

  if (score <= 2) {
    return { label: t('auth.passwordWeak'), level: 'weak', value: 1 }
  }

  if (score === 3) {
    return { label: t('auth.passwordFair'), level: 'fair', value: 2 }
  }

  if (score === 4) {
    return { label: t('auth.passwordGood'), level: 'good', value: 3 }
  }

  return { label: t('auth.passwordStrong'), level: 'strong', value: 4 }
})

const payments = usePayments()
void payments.load()
const paymentFollows = computed(() => {
  const registration = payments.activeStatus.value?.registration
  return Boolean(registration && (registration.cardRequired || registration.feeEnabled))
})

function handleSubmit() {
  emit('submit', {
    username: username.value,
    password: password.value,
    email: email.value,
    displayName: displayName.value,
  })
}
</script>

<template>
  <div data-haptic class="w-full">
    <span class="text-[10px] font-semibold uppercase tracking-[0.2em] text-flixer-accent">{{ t('auth.joinCommunity') }}</span>
    <h1 id="registration-title" class="mt-2 text-2xl font-semibold tracking-tight text-flixer-text sm:text-3xl">
      {{ t('auth.createYourAccountTitle') }}<span class="text-flixer-accent">.</span>
    </h1>
    <p class="mt-1.5 text-sm text-flixer-muted">{{ t('auth.registrationDescription') }}</p>

    <form class="mt-6 flex flex-col gap-3.5" @submit.prevent="handleSubmit">
      <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <AuthField id="registration-display-name" :label="t('auth.displayName')">
          <template #icon>
            <Icon icon="lucide:text" class="ml-3.5 size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
          </template>
          <Input
            id="registration-display-name"
            v-model="displayName"
            type="text"
            name="displayName"
            :placeholder="t('auth.displayNamePlaceholder')"
            autocomplete="nickname"
            maxlength="64"
            :disabled="registrationEnabled !== true"
            class="h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/60 disabled:cursor-not-allowed"
          />
        </AuthField>

        <AuthField id="registration-username" :label="t('auth.username')">
          <template #icon>
            <Icon icon="lucide:user-round" class="ml-3.5 size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
          </template>
          <Input
            id="registration-username"
            v-model.trim="username"
            type="text"
            name="username"
            :placeholder="t('auth.usernamePlaceholder')"
            autocomplete="username"
            autocapitalize="none"
            autocorrect="off"
            spellcheck="false"
            minlength="3"
            maxlength="64"
            pattern="[a-zA-Z0-9_.\-]+"
            :disabled="registrationEnabled !== true"
            class="h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/60 disabled:cursor-not-allowed"
            required
          />
        </AuthField>
      </div>

      <AuthField id="registration-email" :label="t('auth.email')">
        <template #icon>
          <Icon icon="lucide:mail" class="ml-3.5 size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
        </template>
        <Input
          id="registration-email"
          v-model.trim="email"
          type="email"
          name="email"
          :placeholder="t('auth.emailPlaceholder')"
          autocomplete="email"
          autocapitalize="none"
          autocorrect="off"
          spellcheck="false"
          maxlength="254"
          :disabled="registrationEnabled !== true"
          class="h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/60 disabled:cursor-not-allowed"
          required
        />
      </AuthField>

      <AuthField id="registration-password" :label="t('auth.password')">
        <template #icon>
          <Icon icon="lucide:lock-keyhole" class="ml-3.5 size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
        </template>
        <Input
          id="registration-password"
          v-model="password"
          :type="isPasswordVisible ? 'text' : 'password'"
          name="password"
          :placeholder="t('auth.passwordMinimumPlaceholder')"
          autocomplete="new-password"
          minlength="8"
          maxlength="128"
          :disabled="registrationEnabled !== true"
          class="h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/60 disabled:cursor-not-allowed"
          required
        />
        <template #trailing>
          <Button
            class="grid size-10 shrink-0 place-items-center rounded-r text-flixer-muted transition-colors hover:text-flixer-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent disabled:cursor-not-allowed"
            type="button"
            :disabled="registrationEnabled !== true"
            :aria-label="isPasswordVisible ? t('auth.hidePassword') : t('auth.showPassword')"
            @click="isPasswordVisible = !isPasswordVisible"
          >
            <Icon :icon="isPasswordVisible ? 'lucide:eye-off' : 'lucide:eye'" class="size-4" aria-hidden="true" />
          </Button>
        </template>
      </AuthField>

      <div>
        <div class="flex justify-between text-[10px] text-flixer-muted">
          <span>{{ t('auth.passwordStrength') }}</span>
          <span class="font-semibold text-flixer-text/75">{{ passwordStrength.label }}</span>
        </div>
        <div
          class="mt-1.5 grid grid-cols-4 gap-1.5"
          role="meter"
          :aria-label="t('auth.passwordStrength')"
          aria-valuemin="0"
          aria-valuemax="4"
          :aria-valuenow="passwordStrength.value"
          :aria-valuetext="t('auth.passwordStrengthValue', { strength: passwordStrength.label })"
        >
          <span
            v-for="segment in 4"
            :key="segment"
            class="h-1 rounded bg-flixer-border transition-colors"
            :class="
              segment <= passwordStrength.value
                ? {
                    weak: 'bg-rose-400',
                    fair: 'bg-amber-400',
                    good: 'bg-emerald-400',
                    strong: 'bg-teal-300',
                  }[passwordStrength.level]
                : ''
            "
          ></span>
        </div>
        <p class="mt-1.5 text-[10px] leading-4 text-flixer-muted">{{ t('auth.passwordGuidance') }}</p>
      </div>

      <p v-if="!registrationStatusError && registrationEnabled === false" class="text-xs leading-5 text-flixer-muted" role="status">
        {{ t('auth.registrationDisabled') }}
      </p>
      <p v-else-if="!registrationStatusError && registrationEnabled === null" class="text-xs leading-5 text-flixer-muted" role="status">
        {{ t('auth.checkingRegistration') }}
      </p>

      <Button
        class="mt-1 flex h-11 items-center justify-center gap-2 rounded bg-gradient-to-r from-flixer-primary to-flixer-secondary text-sm font-semibold text-white shadow-sm transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent disabled:cursor-wait disabled:opacity-60"
        type="submit"
        :disabled="isSubmitting || registrationEnabled !== true"
        :aria-busy="isSubmitting"
      >
        <span>{{ isSubmitting ? t('auth.creatingAccount') : paymentFollows ? t('payments.signup.continue') : t('auth.createAccount') }}</span>
        <Icon v-if="!isSubmitting" icon="lucide:arrow-right" class="size-4" aria-hidden="true" />
        <span v-else class="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true"></span>
      </Button>
    </form>

    <div v-if="!hideModeSwitch" class="mt-5 border-t border-flixer-border/70 pt-4 text-center text-xs text-flixer-muted">
      <span>{{ t('auth.alreadyHaveAccount') }}</span>
      <Button
        class="ml-1.5 font-semibold text-flixer-accent underline-offset-4 hover:underline"
        type="button"
        @click="emit('switchMode')"
      >
        {{ t('auth.signInInstead') }}
      </Button>
    </div>
  </div>
</template>
