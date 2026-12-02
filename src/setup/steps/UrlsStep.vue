<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import TextInput from '../../components/ui/TextInput.vue'
import AdvancedOptionsToggle from '../AdvancedOptionsToggle.vue'
import OptionCard from '../OptionCard.vue'
import SetupNotice from '../SetupNotice.vue'
import StepFrame from '../StepFrame.vue'
import { useSettingsLoader } from '../useSettingsLoader'
import { useStepForm } from '../useStepForm'

const { t } = useI18n()
const { wizard, busy, message, fieldErrors, save } = useStepForm('urls')
const { fetchSettings, saveSettings } = useSettingsLoader()
const config = wizard.progress.value.config

const urlsLocked = computed(() => ['publicUrl', 'appUrl', 'passkeyRpId', 'passkeyOrigins', 'passkeyRpName'].some((name) => config[name]?.locked))
const publicUrl = ref(config.publicUrl?.value || window.location.origin)
const appUrl = ref(config.appUrl?.value ?? '')
const passkeyRpId = ref(config.passkeyRpId?.value ?? '')
const passkeyRpName = ref(config.passkeyRpName?.value ?? '')
const passkeyOrigins = ref(config.passkeyOrigins?.value ?? '')

// Server Identity & Access (PostgreSQL settings)
const serverName = ref('')
const registrationEnabled = ref(true)
const quickConnectEnabled = ref(false)
const loginBanner = ref('')
const emailVerificationRequired = ref(true)
const trustedProxiesEnabled = ref(false)
const trustedProxyAddresses = ref('')
const throttleEnabled = ref(true)

onMounted(async () => {
  const settings = await fetchSettings()
  if (typeof settings.server_name === 'string') serverName.value = settings.server_name
  if (typeof settings.registration_enabled === 'boolean') registrationEnabled.value = settings.registration_enabled
  if (typeof settings.quick_connect_enabled === 'boolean') quickConnectEnabled.value = settings.quick_connect_enabled
  if (typeof settings.login_banner === 'string') loginBanner.value = settings.login_banner
  if (typeof settings.email_verification_required === 'boolean') emailVerificationRequired.value = settings.email_verification_required
  const proxies = settings.trusted_proxies as { enabled?: boolean; addresses?: string[] } | undefined
  if (proxies) {
    trustedProxiesEnabled.value = Boolean(proxies.enabled)
    trustedProxyAddresses.value = Array.isArray(proxies.addresses) ? proxies.addresses.join(', ') : ''
  }
  const loginSecurity = settings.login_security as { throttleEnabled?: boolean } | undefined
  if (loginSecurity && typeof loginSecurity.throttleEnabled === 'boolean') {
    throttleEnabled.value = loginSecurity.throttleEnabled
  }
})

const isHttpWarning = computed(() => {
  try {
    const url = new URL(publicUrl.value)
    return url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  } catch {
    return false
  }
})

const advancedCustomizedCount = computed(() => {
  let count = 0
  if (appUrl.value.trim()) count += 1
  if (passkeyRpId.value.trim()) count += 1
  if (passkeyRpName.value.trim()) count += 1
  if (passkeyOrigins.value.trim()) count += 1
  if (loginBanner.value.trim()) count += 1
  if (trustedProxiesEnabled.value) count += 1
  if (!emailVerificationRequired.value) count += 1
  if (!throttleEnabled.value) count += 1
  return count
})

async function submit(): Promise<boolean> {
  if (!urlsLocked.value) {
    const values: Record<string, string> = {
      publicUrl: publicUrl.value.trim(),
      appUrl: appUrl.value.trim(),
      passkeyRpId: passkeyRpId.value.trim(),
      passkeyRpName: passkeyRpName.value.trim(),
      passkeyOrigins: passkeyOrigins.value.trim(),
    }
    if ((await save(values)) === null) return false
  }

  const settingsToSave: Record<string, unknown> = {
    server_name: serverName.value.trim() || null,
    server_address: publicUrl.value.trim() || null,
    registration_enabled: registrationEnabled.value,
    quick_connect_enabled: quickConnectEnabled.value,
    login_banner: loginBanner.value.trim(),
    email_verification_required: emailVerificationRequired.value,
    trusted_proxies: {
      enabled: trustedProxiesEnabled.value,
      addresses: trustedProxyAddresses.value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    },
    login_security: {
      timingEnabled: true,
      minimumMs: 400,
      jitterMs: 40,
      throttleEnabled: throttleEnabled.value,
      ipLimit: 20,
      usernameLimit: 10,
      windowSeconds: 60,
    },
  }

  const err = await saveSettings(settingsToSave)
  if (err) {
    message.value = err
    return false
  }
  return true
}

defineExpose({ submit })
</script>

<template>
  <StepFrame :title="t('setup.urls.title')" :description="t('setup.urls.description')">
    <form class="flex flex-col gap-4" @submit.prevent="wizard.advance()">
      <TextInput v-model="serverName" :label="t('setup.urls.serverName')" :hint="t('setup.urls.serverNameHint')" placeholder="My Flixer Server" maxlength="64" :disabled="busy" />

      <SetupNotice v-if="urlsLocked" kind="info">{{ t('setup.lockedByEnvironment') }}</SetupNotice>
      <template v-else>
        <TextInput v-model.trim="publicUrl" :label="t('setup.urls.publicUrl')" :hint="fieldErrors.publicUrl || fieldErrors.passkeyOrigins || fieldErrors.passkeyRpId || t('setup.urls.hint')" placeholder="https://flixer.example.com" autocomplete="url" spellcheck="false" :disabled="busy" />
        <SetupNotice v-if="isHttpWarning" kind="warning">
          {{ t('setup.urls.insecureWarning') }}
        </SetupNotice>
      </template>

      <div class="grid gap-3 sm:grid-cols-2">
        <OptionCard v-model="registrationEnabled" icon="lucide:user-plus" :title="t('setup.urls.registration')" :description="t('setup.urls.registrationDesc')" :disabled="busy" />
        <OptionCard v-model="quickConnectEnabled" icon="lucide:qr-code" :title="t('setup.urls.quickConnect')" :description="t('setup.urls.quickConnectDesc')" :disabled="busy" />
      </div>

      <AdvancedOptionsToggle :hint="t('setup.urls.advancedHint')" :customized-count="advancedCustomizedCount">
        <template v-if="!urlsLocked">
          <div class="grid gap-3 sm:grid-cols-2">
            <TextInput v-model.trim="appUrl" :label="t('setup.urls.appUrl')" :hint="fieldErrors.appUrl || t('setup.urls.appUrlHint')" autocomplete="off" spellcheck="false" :disabled="busy" />
            <TextInput v-model.trim="passkeyRpName" :label="t('setup.urls.passkeyRpName')" :hint="t('setup.urls.passkeyRpNameHint')" placeholder="Flixer" autocomplete="off" :disabled="busy" />
            <TextInput v-model.trim="passkeyRpId" :label="t('setup.urls.passkeyRpId')" :hint="t('setup.urls.passkeyRpIdHint')" autocomplete="off" spellcheck="false" :disabled="busy" />
            <TextInput v-model.trim="passkeyOrigins" :label="t('setup.urls.passkeyOrigins')" :hint="t('setup.urls.passkeyOriginsHint')" autocomplete="off" spellcheck="false" :disabled="busy" />
          </div>
        </template>

        <TextInput v-model="loginBanner" :label="t('setup.urls.loginBanner')" :hint="t('setup.urls.loginBannerHint')" placeholder="Welcome to our family media server" maxlength="240" :disabled="busy" />

        <div class="grid gap-3 sm:grid-cols-2">
          <OptionCard v-model="emailVerificationRequired" icon="lucide:mail-check" :title="t('setup.urls.emailVerification')" :description="t('setup.urls.emailVerificationDesc')" :disabled="busy" />
          <OptionCard v-model="throttleEnabled" icon="lucide:shield-alert" :title="t('setup.urls.loginThrottle')" :description="t('setup.urls.loginThrottleDesc')" :disabled="busy" />
        </div>

        <OptionCard v-model="trustedProxiesEnabled" icon="lucide:network" :title="t('setup.urls.trustedProxies')" :description="t('setup.urls.trustedProxiesDesc')" :disabled="busy">
          <TextInput v-model.trim="trustedProxyAddresses" :label="t('setup.urls.trustedProxyAddresses')" placeholder="127.0.0.1, 172.16.0.0/12" autocomplete="off" spellcheck="false" :disabled="busy" />
        </OptionCard>
      </AdvancedOptionsToggle>
    </form>
    <SetupNotice v-if="message" kind="error">{{ message }}</SetupNotice>
  </StepFrame>
</template>
