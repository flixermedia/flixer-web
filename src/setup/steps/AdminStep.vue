<script setup lang="ts">
import { browserSupportsWebAuthn } from '@simplewebauthn/browser'
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getAccessToken, getPasskeyRegistrationOptions, register, registerPasskey, saveAccessToken } from '../../api'
import TextInput from '../../components/ui/TextInput.vue'
import OptionCard from '../OptionCard.vue'
import SetupNotice from '../SetupNotice.vue'
import StepFrame from '../StepFrame.vue'
import { useStepForm } from '../useStepForm'
import { catchError } from '../../utils/catchError'

const { t } = useI18n()
const { wizard, busy, message, save, run } = useStepForm('admin')

const accountCreated = ref(wizard.progress.value.adminExists && getAccessToken() !== null)
const username = ref('')
const displayName = ref('')
const email = ref('')
const password = ref('')
const confirm = ref('')

const passkeySupported = browserSupportsWebAuthn()
const setupPasskey = ref(false)
const passkeyName = ref('')
const passkeyRegistered = ref(false)
const passkeyError = ref('')

const errors = reactive({
  username: '',
  email: '',
  password: '',
  confirm: '',
})

watch(username, () => (errors.username = ''))
watch(email, () => (errors.email = ''))
watch(password, () => (errors.password = ''))
watch(confirm, () => (errors.confirm = ''))

const passwordStrength = computed(() => {
  const value = password.value
  if (!value) return 0
  let score = 0
  if (value.length >= 8) score += 1
  if (value.length >= 12) score += 1
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1
  if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) score += 1
  return score
})

function validateForm(): boolean {
  errors.username = ''
  errors.email = ''
  errors.password = ''
  errors.confirm = ''

  const u = username.value.trim()
  if (u.length < 3) {
    errors.username = t('setup.admin.errors.usernameLength')
  } else if (!/^[a-zA-Z0-9_.-]+$/.test(u)) {
    errors.username = t('setup.admin.errors.usernamePattern')
  }

  const e = email.value.trim()
  if (!e || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
    errors.email = t('setup.admin.errors.emailInvalid')
  }

  if (password.value.length < 8) {
    errors.password = t('setup.admin.errors.passwordLength')
  }

  if (password.value !== confirm.value) {
    errors.confirm = t('setup.admin.mismatch')
  }

  return !errors.username && !errors.email && !errors.password && !errors.confirm
}

async function enrollPasskey(): Promise<boolean> {
  passkeyError.value = ''
  const [optErr, options] = await catchError(getPasskeyRegistrationOptions(password.value))
  if (optErr || !options) {
    passkeyError.value = optErr instanceof Error ? optErr.message : t('setup.admin.passkey.failed')
    return false
  }
  const [regErr] = await catchError(registerPasskey(options, passkeyName.value.trim() || t('setup.admin.passkey.defaultName')))
  if (regErr) {
    passkeyError.value = regErr instanceof Error ? regErr.message : t('setup.admin.passkey.failed')
    return false
  }
  passkeyRegistered.value = true
  return true
}

async function submit(): Promise<boolean> {
  message.value = ''
  passkeyError.value = ''

  if (!accountCreated.value) {
    if (!validateForm()) {
      message.value = t('setup.admin.errors.fixFields')
      return false
    }
    const created = await run(() => register(username.value.trim(), password.value, email.value.trim(), displayName.value.trim() || undefined))
    if (!created) return false
    if (!('accessToken' in created)) {
      message.value = t('setup.admin.verification')
      return false
    }
    saveAccessToken(created.accessToken)
    accountCreated.value = true
  }

  if (passkeySupported && setupPasskey.value && !passkeyRegistered.value) {
    const ok = await enrollPasskey()
    if (!ok) return false
  }

  return (await save({})) !== null
}

defineExpose({ submit })
</script>

<template>
  <StepFrame :title="t('setup.admin.title')" :description="t('setup.admin.description')">
    <SetupNotice v-if="accountCreated" kind="success">{{ t('setup.admin.exists') }}</SetupNotice>
    <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="wizard.advance()">
      <div class="grid gap-4 sm:grid-cols-2">
        <TextInput v-model.trim="username" :label="t('auth.username')" :error="errors.username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="64" :disabled="busy" />
        <TextInput v-model="displayName" :label="t('auth.displayName')" autocomplete="nickname" maxlength="64" :disabled="busy" />
      </div>
      <TextInput v-model.trim="email" type="email" :label="t('auth.email')" :error="errors.email" autocomplete="email" maxlength="254" :disabled="busy" />
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="flex flex-col gap-1.5">
          <TextInput v-model="password" type="password" :label="t('auth.password')" :hint="t('auth.passwordGuidance')" :error="errors.password" autocomplete="new-password" minlength="8" maxlength="128" :disabled="busy" />
          <div v-if="password" class="flex gap-1 pt-0.5" aria-hidden="true">
            <span
              v-for="bar in 4"
              :key="bar"
              class="h-1 flex-1 rounded-full transition-colors"
              :class="
                passwordStrength >= bar
                  ? passwordStrength <= 1
                    ? 'bg-rose-400'
                    : passwordStrength <= 2
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                  : 'bg-flixer-border'
              "
            />
          </div>
        </div>
        <TextInput v-model="confirm" type="password" :label="t('setup.admin.confirm')" :error="errors.confirm" autocomplete="new-password" maxlength="128" :disabled="busy" />
      </div>
    </form>

    <OptionCard
      v-if="passkeySupported"
      v-model="setupPasskey"
      icon="lucide:fingerprint"
      :title="t('setup.admin.passkey.title')"
      :description="t('setup.admin.passkey.description')"
      :badge="passkeyRegistered ? t('setup.finish_.configured') : t('setup.optional')"
      :disabled="busy || passkeyRegistered"
    >
      <div class="flex flex-col gap-3">
        <TextInput
          v-model="passkeyName"
          :label="t('setup.admin.passkey.nameLabel')"
          :placeholder="t('setup.admin.passkey.defaultName')"
          maxlength="64"
          autocomplete="off"
          :disabled="busy || passkeyRegistered"
        />
        <SetupNotice v-if="passkeyRegistered" kind="success">{{ t('setup.admin.passkey.added') }}</SetupNotice>
        <SetupNotice v-if="passkeyError" kind="error">{{ passkeyError }}</SetupNotice>
      </div>
    </OptionCard>

    <SetupNotice v-if="message" kind="error">{{ message }}</SetupNotice>
  </StepFrame>
</template>
