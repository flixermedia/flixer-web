<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { computed, inject, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { sendTestEmail } from '../../api'
import TextInput from '../../components/ui/TextInput.vue'
import AdvancedOptionsToggle from '../AdvancedOptionsToggle.vue'
import OptionCard from '../OptionCard.vue'
import SetupNotice from '../SetupNotice.vue'
import StepFrame from '../StepFrame.vue'
import { WIZARD_KEY } from '../stepContract'
import { useSettingsLoader } from '../useSettingsLoader'
import { catchError } from '../../utils/catchError'

const { t } = useI18n()
const wizard = inject(WIZARD_KEY)!
const { fetchSettings, saveSettings } = useSettingsLoader()

const busy = ref(false)
const message = ref('')

// Basic Feature Cards
const requestsEnabled = ref(false)
const requestsAutoApprove = ref(false)

const aiEnabled = ref(false)
const aiProfile = ref<'auto' | 'fast' | 'quality'>('auto')
const aiAllowDownloads = ref(true)

const smtpEnabled = ref(false)
const smtpHost = ref('')
const smtpPort = ref('587')
const smtpSecure = ref(false)
const smtpUser = ref('')
const smtpPassword = ref('')
const smtpFrom = ref('')
const testingEmail = ref(false)
const emailTestResult = ref<{ ok: boolean; message: string } | null>(null)

const notificationsEnabled = ref(true)
const notificationsNewMedia = ref(true)

const backupsSchedule = ref<'off' | 'daily' | 'weekly'>('off')
const updatesCheckEnabled = ref(true)
const updatesAutoUpdate = ref(false)

// Advanced Features
const chatEnabled = ref(true)
const chatE2eeEnabled = ref(false)
const callsEnabled = ref(false)
const issueReportsEnabled = ref(true)
const sentryEnabled = ref(true)
const logSuccessfulRequests = ref(false)

const advancedCustomizedCount = computed(() => {
  let count = 0
  if (!chatEnabled.value || chatE2eeEnabled.value) count += 1
  if (callsEnabled.value) count += 1
  if (!issueReportsEnabled.value) count += 1
  if (!sentryEnabled.value || logSuccessfulRequests.value) count += 1
  return count
})

onMounted(async () => {
  const s = await fetchSettings()
  if (typeof s.requests_enabled === 'boolean') requestsEnabled.value = s.requests_enabled
  if (typeof s.requests_auto_approve === 'boolean') requestsAutoApprove.value = s.requests_auto_approve
  if (typeof s.ai_enabled === 'boolean') aiEnabled.value = s.ai_enabled
  if (s.ai_profile === 'auto' || s.ai_profile === 'fast' || s.ai_profile === 'quality') aiProfile.value = s.ai_profile
  if (typeof s.ai_allow_downloads === 'boolean') aiAllowDownloads.value = s.ai_allow_downloads

  if (typeof s.smtp_host === 'string' && s.smtp_host) {
    smtpEnabled.value = true
    smtpHost.value = s.smtp_host
  }
  if (typeof s.smtp_port === 'number') smtpPort.value = String(s.smtp_port)
  if (typeof s.smtp_secure === 'boolean') smtpSecure.value = s.smtp_secure
  if (typeof s.smtp_user === 'string') smtpUser.value = s.smtp_user
  if (typeof s.smtp_from === 'string') smtpFrom.value = s.smtp_from

  if (typeof s.notifications_enabled === 'boolean') notificationsEnabled.value = s.notifications_enabled
  if (typeof s.notifications_new_media_enabled === 'boolean') notificationsNewMedia.value = s.notifications_new_media_enabled
  if (s.backups_schedule === 'off' || s.backups_schedule === 'daily' || s.backups_schedule === 'weekly') backupsSchedule.value = s.backups_schedule
  if (typeof s.updates_check_enabled === 'boolean') updatesCheckEnabled.value = s.updates_check_enabled
  if (typeof s.updates_auto_update === 'boolean') updatesAutoUpdate.value = s.updates_auto_update

  if (typeof s.chat_enabled === 'boolean') chatEnabled.value = s.chat_enabled
  if (typeof s.chat_e2ee_enabled === 'boolean') chatE2eeEnabled.value = s.chat_e2ee_enabled
  if (typeof s.calls_enabled === 'boolean') callsEnabled.value = s.calls_enabled
  if (typeof s.issue_reports_enabled === 'boolean') issueReportsEnabled.value = s.issue_reports_enabled
  if (typeof s.sentry_enabled === 'boolean') sentryEnabled.value = s.sentry_enabled
  if (typeof s.log_successful_api_requests === 'boolean') logSuccessfulRequests.value = s.log_successful_api_requests
})

async function saveAll(): Promise<boolean> {
  const payload: Record<string, unknown> = {
    requests_enabled: requestsEnabled.value,
    requests_auto_approve: requestsAutoApprove.value,
    ai_enabled: aiEnabled.value,
    ai_profile: aiProfile.value,
    ai_allow_downloads: aiAllowDownloads.value,
    notifications_enabled: notificationsEnabled.value,
    notifications_new_media_enabled: notificationsNewMedia.value,
    backups_schedule: backupsSchedule.value,
    updates_check_enabled: updatesCheckEnabled.value,
    updates_auto_update: updatesAutoUpdate.value,
    chat_enabled: chatEnabled.value,
    chat_e2ee_enabled: chatE2eeEnabled.value,
    calls_enabled: callsEnabled.value,
    issue_reports_enabled: issueReportsEnabled.value,
    sentry_enabled: sentryEnabled.value,
    log_successful_api_requests: logSuccessfulRequests.value,
  }
  if (smtpEnabled.value && smtpHost.value.trim()) {
    payload.smtp_host = smtpHost.value.trim()
    payload.smtp_port = Number(smtpPort.value) || 587
    payload.smtp_secure = smtpSecure.value
    payload.smtp_user = smtpUser.value.trim()
    if (smtpPassword.value) payload.smtp_password = smtpPassword.value
    payload.smtp_from = smtpFrom.value.trim()
  }
  const err = await saveSettings(payload)
  if (err) {
    message.value = err
    return false
  }
  return true
}

async function testEmail(): Promise<void> {
  testingEmail.value = true
  emailTestResult.value = null
  try {
    if (!(await saveAll())) return
    const [err, res] = await catchError(sendTestEmail())
    if (err) {
      emailTestResult.value = { ok: false, message: err instanceof Error ? err.message : t('setup.connectionFailed') }
      return
    }
    emailTestResult.value = { ok: true, message: t('setup.features.email.sent', { email: res?.sentTo ?? '' }) }
  } finally {
    testingEmail.value = false
  }
}

async function submit(): Promise<boolean> {
  busy.value = true
  message.value = ''
  try {
    if (!(await saveAll())) return false
    wizard.progress.value.completedSteps = [...new Set([...wizard.progress.value.completedSteps, 'features'])]
    return true
  } finally {
    busy.value = false
  }
}

defineExpose({ submit })
</script>

<template>
  <StepFrame :title="t('setup.features.title')" :description="t('setup.features.description')" optional>
    <div class="flex flex-col gap-3">
      <!-- Media Requests -->
      <OptionCard v-model="requestsEnabled" icon="lucide:inbox" :title="t('setup.features.requests.title')" :description="t('setup.features.requests.description')" :disabled="busy">
        <label class="flex items-center gap-2.5 text-xs font-medium text-flixer-text">
          <input v-model="requestsAutoApprove" type="checkbox" class="accent-flixer-primary" />
          {{ t('setup.features.requests.autoApprove') }}
        </label>
      </OptionCard>

      <!-- Flixer AI -->
      <OptionCard v-model="aiEnabled" icon="lucide:sparkles" :title="t('setup.features.ai.title')" :description="t('setup.features.ai.description')" :disabled="busy">
        <div class="flex flex-col gap-3">
          <div class="flex flex-wrap gap-2">
            <button
              v-for="prof in ['auto', 'fast', 'quality'] as const"
              :key="prof"
              type="button"
              class="rounded-lg border px-3 py-1.5 text-xs font-semibold capitalize transition"
              :class="aiProfile === prof ? 'border-flixer-accent/60 bg-flixer-primary/20 text-flixer-text' : 'border-flixer-border bg-flixer-background/40 text-flixer-muted'"
              @click="aiProfile = prof"
            >
              {{ prof }}
            </button>
          </div>
          <label class="flex items-center gap-2.5 text-xs font-medium text-flixer-text">
            <input v-model="aiAllowDownloads" type="checkbox" class="accent-flixer-primary" />
            {{ t('setup.features.ai.allowDownloads') }}
          </label>
        </div>
      </OptionCard>

      <!-- Email / SMTP -->
      <OptionCard v-model="smtpEnabled" icon="lucide:mail" :title="t('setup.features.email.title')" :description="t('setup.features.email.description')" :disabled="busy">
        <div class="flex flex-col gap-3">
          <div class="grid gap-3 sm:grid-cols-2">
            <TextInput v-model.trim="smtpHost" :label="t('setup.features.email.host')" placeholder="smtp.example.com" :disabled="busy" />
            <TextInput v-model.trim="smtpPort" type="number" :label="t('setup.features.email.port')" placeholder="587" :disabled="busy" />
            <TextInput v-model.trim="smtpUser" :label="t('setup.features.email.user')" autocomplete="off" :disabled="busy" />
            <TextInput v-model="smtpPassword" type="password" name="flixer-smtp-password" :label="t('setup.features.email.password')" autocomplete="new-password" data-1p-ignore data-lpignore="true" data-bwignore :disabled="busy" />
          </div>
          <TextInput v-model.trim="smtpFrom" :label="t('setup.features.email.from')" placeholder="Flixer <noreply@example.com>" :disabled="busy" />
          <div class="flex flex-wrap items-center justify-between gap-3">
            <label class="flex items-center gap-2 text-xs font-medium text-flixer-text">
              <input v-model="smtpSecure" type="checkbox" class="accent-flixer-primary" />
              {{ t('setup.features.email.secure') }}
            </label>
            <Button type="button" class="h-8 rounded-lg border border-flixer-border bg-transparent px-3 text-xs font-semibold text-flixer-text hover:border-flixer-accent/50 disabled:opacity-50" :disabled="busy || testingEmail || !smtpHost.trim()" @click="void testEmail()">
              {{ testingEmail ? t('setup.working') : t('setup.features.email.test') }}
            </Button>
          </div>
          <SetupNotice v-if="emailTestResult" :kind="emailTestResult.ok ? 'success' : 'error'">{{ emailTestResult.message }}</SetupNotice>
        </div>
      </OptionCard>

      <!-- Push Notifications -->
      <OptionCard v-model="notificationsEnabled" icon="lucide:bell" :title="t('setup.features.notifications.title')" :description="t('setup.features.notifications.description')" :disabled="busy">
        <label class="flex items-center gap-2.5 text-xs font-medium text-flixer-text">
          <input v-model="notificationsNewMedia" type="checkbox" class="accent-flixer-primary" />
          {{ t('setup.features.notifications.newMedia') }}
        </label>
      </OptionCard>

      <!-- Backups & Updates -->
      <div class="rounded-lg border border-flixer-border/80 bg-flixer-surface/50 p-4">
        <div class="flex flex-col gap-3">
          <div class="flex items-center gap-2.5">
            <span class="flex size-8 items-center justify-center rounded-lg bg-flixer-primary/15 text-flixer-accent">
              <Icon icon="lucide:hard-drive-download" class="size-4" aria-hidden="true" />
            </span>
            <div>
              <h4 class="text-sm font-semibold text-flixer-text">{{ t('setup.features.maintenance.title') }}</h4>
              <p class="text-xs text-flixer-muted">{{ t('setup.features.maintenance.description') }}</p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <span class="text-xs font-medium text-flixer-muted">{{ t('setup.features.maintenance.backups') }}:</span>
            <button
              v-for="sched in ['off', 'daily', 'weekly'] as const"
              :key="sched"
              type="button"
              class="rounded-lg border px-3 py-1 text-xs font-semibold capitalize transition"
              :class="backupsSchedule === sched ? 'border-flixer-accent/60 bg-flixer-primary/20 text-flixer-text' : 'border-flixer-border bg-flixer-background/40 text-flixer-muted'"
              @click="backupsSchedule = sched"
            >
              {{ sched }}
            </button>
          </div>
          <div class="flex flex-wrap gap-4 pt-1">
            <label class="flex items-center gap-2 text-xs font-medium text-flixer-text">
              <input v-model="updatesCheckEnabled" type="checkbox" class="accent-flixer-primary" />
              {{ t('setup.features.maintenance.checkUpdates') }}
            </label>
            <label class="flex items-center gap-2 text-xs font-medium text-flixer-text">
              <input v-model="updatesAutoUpdate" type="checkbox" class="accent-flixer-primary" />
              {{ t('setup.features.maintenance.autoUpdate') }}
            </label>
          </div>
        </div>
      </div>
    </div>

    <AdvancedOptionsToggle :hint="t('setup.features.advancedHint')" :customized-count="advancedCustomizedCount">
      <OptionCard v-model="chatEnabled" icon="lucide:message-circle" :title="t('setup.features.chat.title')" :description="t('setup.features.chat.description')" :disabled="busy">
        <label class="flex items-center gap-2.5 text-xs font-medium text-flixer-text">
          <input v-model="chatE2eeEnabled" type="checkbox" class="accent-flixer-primary" />
          {{ t('setup.features.chat.e2ee') }}
        </label>
      </OptionCard>
      <OptionCard v-model="callsEnabled" icon="lucide:phone" :title="t('setup.features.calls.title')" :description="t('setup.features.calls.description')" :disabled="busy" />
      <OptionCard v-model="issueReportsEnabled" icon="lucide:flag" :title="t('setup.features.issueReports.title')" :description="t('setup.features.issueReports.description')" :disabled="busy" />
      <OptionCard v-model="sentryEnabled" icon="lucide:activity" :title="t('setup.features.telemetry.title')" :description="t('setup.features.telemetry.description')" :disabled="busy">
        <label class="flex items-center gap-2.5 text-xs font-medium text-flixer-text">
          <input v-model="logSuccessfulRequests" type="checkbox" class="accent-flixer-primary" />
          {{ t('setup.features.telemetry.logRequests') }}
        </label>
      </OptionCard>
    </AdvancedOptionsToggle>

    <SetupNotice v-if="message" kind="error">{{ message }}</SetupNotice>
  </StepFrame>
</template>
