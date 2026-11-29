<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import UiButton from '../ui/UiButton.vue'
import UiFileTrigger from '../ui/UiFileTrigger.vue'
import UiPasswordInput from '../ui/UiPasswordInput.vue'
import { getChatEncryptionStatus, getChatMlsDevices, revokeChatMlsDevice, type ChatMlsDeviceSummary } from '../../api'
import { ChatMlsDeviceUnavailableError, exportChatMlsHistory, importChatMlsHistory, initializeChatMlsDevice, syncChatMlsHistoryBackup } from '../../composables/chatMlsClient'
import { confirmAction } from '../../composables/confirm'
import { describeRequestError, useProfile } from '../../composables/useProfile'
import { isWebCryptoAvailable } from '../../utils/webCrypto'

const { t } = useI18n()
const { profile, load: loadProfile } = useProfile()
const enabled = ref(false)
const encryptionRequired = ref(false)
const loading = ref(true)
const devices = ref<ChatMlsDeviceSummary[]>([])
const currentDeviceId = ref('')
const error = ref('')
const notice = ref('')
const busyDeviceId = ref('')
const exportPassphrase = ref('')
const importPassphrase = ref('')
const transferFile = ref<File | null>(null)
const historyPassword = ref('')
const historySyncing = ref(false)

function describeChatError(reason: unknown, fallback: string) {
  if (reason instanceof ChatMlsDeviceUnavailableError) return t(`settings.chatEncryption.device${reason.reason === 'revoked' ? 'Revoked' : 'Missing'}`)
  return describeRequestError(reason, fallback)
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const status = await getChatEncryptionStatus()
    const supported = status.supported && isWebCryptoAvailable()
    enabled.value = supported
    encryptionRequired.value = status.enabled
    if (!supported) return
    await loadProfile()
    if (!profile.value?.id) throw new Error(t('settings.chatEncryption.accountUnavailable'))
    const device = await initializeChatMlsDevice(profile.value.id)
    if (!device) throw new Error(t('settings.chatEncryption.deviceUnavailable'))
    currentDeviceId.value = device.deviceId
    devices.value = (await getChatMlsDevices()).devices
  } catch (reason) {
    error.value = describeChatError(reason, t('settings.chatEncryption.loadFailed'))
    if (reason instanceof ChatMlsDeviceUnavailableError) {
      try {
        devices.value = (await getChatMlsDevices()).devices
      } catch (listError) {
        console.error('[chat encryption] could not load devices', listError)
      }
    }
  } finally {
    loading.value = false
  }
}

async function syncHistory() {
  if (!profile.value?.id || !historyPassword.value) return
  historySyncing.value = true
  error.value = ''
  notice.value = ''
  try {
    await syncChatMlsHistoryBackup(profile.value.id, historyPassword.value)
    historyPassword.value = ''
    notice.value = t('settings.chatEncryption.historySynced')
  } catch (reason) {
    error.value = describeChatError(reason, t('settings.chatEncryption.historySyncFailed'))
  } finally {
    historySyncing.value = false
  }
}

async function revoke(device: ChatMlsDeviceSummary) {
  const confirmed = await confirmAction(t('settings.chatEncryption.revokeConfirm', { name: device.name }), {
    title: t('settings.chatEncryption.revokeTitle'),
    confirmLabel: t('settings.chatEncryption.revoke'),
    danger: true,
  })
  if (!confirmed) return
  busyDeviceId.value = device.deviceId
  error.value = ''
  try {
    await revokeChatMlsDevice(device.deviceId)
    devices.value = devices.value.map((item) => item.deviceId === device.deviceId ? { ...item, status: 'revoked' } : item)
  } catch (reason) {
    error.value = describeRequestError(reason, t('settings.chatEncryption.actionFailed'))
  } finally {
    busyDeviceId.value = ''
  }
}

async function exportHistory() {
  if (!profile.value?.id || !currentDeviceId.value) return
  error.value = ''
  notice.value = ''
  try {
    const transfer = await exportChatMlsHistory(profile.value.id, currentDeviceId.value, exportPassphrase.value)
    const url = URL.createObjectURL(new Blob([transfer], { type: 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'flixer-chat-history.flixer-chat-history'
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
    exportPassphrase.value = ''
  } catch (reason) {
    error.value = describeRequestError(reason, t('settings.chatEncryption.exportFailed'))
  }
}

function chooseTransfer(files: File[]) {
  transferFile.value = files[0] ?? null
}

async function importHistory() {
  if (!profile.value?.id || !currentDeviceId.value || !transferFile.value) return
  error.value = ''
  notice.value = ''
  try {
    if (transferFile.value.size > 40 * 1024 * 1024) throw new Error(t('settings.chatEncryption.transferTooLarge'))
    const count = await importChatMlsHistory(
      profile.value.id,
      currentDeviceId.value,
      await transferFile.value.text(),
      importPassphrase.value,
    )
    notice.value = t('settings.chatEncryption.imported', { count })
    transferFile.value = null
    importPassphrase.value = ''
  } catch (reason) {
    error.value = describeRequestError(reason, t('settings.chatEncryption.importFailed'))
  }
}

onMounted(() => void load())
</script>

<template>
  <section aria-labelledby="chat-encryption-heading">
    <h2 id="chat-encryption-heading" class="text-lg font-semibold">{{ t('settings.chatEncryption.title') }}</h2>
    <p class="mt-1 text-sm text-flixer-muted">{{ t('settings.chatEncryption.description') }}</p>
    <p v-if="loading" class="mt-5 text-sm text-flixer-muted">{{ t('common.loading') }}</p>
    <p v-else-if="!enabled" class="mt-5 rounded border border-white/10 bg-white/5 p-4 text-sm text-flixer-muted">{{ t('settings.chatEncryption.disabled') }}</p>
    <template v-else>
      <p class="mt-5 rounded border border-flixer-accent/20 bg-flixer-accent/5 p-4 text-sm text-flixer-muted">{{ t('settings.chatEncryption.localOnly') }}</p>
      <p v-if="!encryptionRequired" class="mt-3 rounded border border-white/10 bg-white/5 p-4 text-sm text-flixer-muted">{{ t('settings.chatEncryption.defaultDisabled') }}</p>
      <p v-if="error" class="mt-4 text-sm text-red-400" role="alert">{{ error }}</p>
      <p v-if="notice" class="mt-4 text-sm text-green-400" role="status">{{ notice }}</p>

      <section class="mt-6" aria-labelledby="chat-devices-heading">
        <h3 id="chat-devices-heading" class="text-sm font-semibold text-white">{{ t('settings.chatEncryption.devices') }}</h3>
        <ul class="mt-3 divide-y divide-white/5 rounded border border-white/10">
          <li v-for="device in devices" :key="device.deviceId" class="flex flex-wrap items-center justify-between gap-3 p-3">
            <div class="min-w-0">
              <p class="truncate text-sm font-medium text-white">{{ device.name }} <span v-if="device.deviceId === currentDeviceId" class="text-flixer-muted">({{ t('settings.chatEncryption.thisDevice') }})</span></p>
              <p class="mt-0.5 text-xs text-flixer-muted">{{ t(`settings.chatEncryption.status.${device.status}`) }} · {{ new Date(device.createdAt).toLocaleDateString() }}</p>
            </div>
            <span class="flex shrink-0 gap-2">
              <UiButton
                v-if="device.status !== 'revoked' && device.deviceId !== currentDeviceId"
                variant="secondary"
                size="xs"
                :disabled="busyDeviceId !== ''"
                @click="revoke(device)"
              >{{ t('settings.chatEncryption.revoke') }}</UiButton>
            </span>
          </li>
        </ul>
        <p v-if="devices.length === 0" class="mt-3 text-sm text-flixer-muted">{{ t('settings.chatEncryption.noDevices') }}</p>
      </section>

      <section class="mt-8 border-t border-white/10 pt-6" aria-labelledby="chat-history-transfer-heading">
        <h3 id="chat-history-transfer-heading" class="text-sm font-semibold text-white">{{ t('settings.chatEncryption.transferTitle') }}</h3>
        <p class="mt-1 text-sm text-flixer-muted">{{ t('settings.chatEncryption.transferDescription') }}</p>
        <form class="mt-4 flex flex-wrap items-end gap-3" @submit.prevent="syncHistory">
          <UiPasswordInput
            v-model="historyPassword"
            :label="t('settings.chatEncryption.accountPassword')"
            auto-complete="current-password"
            required
            class="min-w-60 flex-1"
          />
          <UiButton type="submit" variant="secondary" class="bg-white text-flixer-background hover:bg-white/85" :disabled="historySyncing || !historyPassword">{{ historySyncing ? t('common.loading') : t('settings.chatEncryption.syncHistory') }}</UiButton>
        </form>
        <div class="mt-4 grid gap-5 lg:grid-cols-2">
          <form class="space-y-3" @submit.prevent="exportHistory">
            <UiPasswordInput
              v-model="exportPassphrase"
              :label="t('settings.chatEncryption.exportPassphrase')"
              auto-complete="new-password"
              minlength="12"
              required
            />
            <UiButton type="submit" variant="secondary" size="sm" class="bg-white text-flixer-background hover:bg-white/85">{{ t('settings.chatEncryption.export') }}</UiButton>
          </form>
          <form class="space-y-3" @submit.prevent="importHistory">
            <div class="space-y-1.5">
              <span class="block text-xs font-semibold text-flixer-muted">{{ t('settings.chatEncryption.transferFile') }}</span>
              <div class="flex items-center gap-2">
                <UiFileTrigger
                  accept=".flixer-chat-history,application/json"
                  :label="t('settings.chatEncryption.transferFile')"
                  @change="chooseTransfer"
                />
                <span v-if="transferFile" class="truncate text-xs text-flixer-muted">{{ transferFile.name }}</span>
              </div>
            </div>
            <UiPasswordInput
              v-model="importPassphrase"
              :label="t('settings.chatEncryption.importPassphrase')"
              auto-complete="off"
              required
            />
            <UiButton type="submit" variant="secondary" size="sm" :disabled="!transferFile">{{ t('settings.chatEncryption.import') }}</UiButton>
          </form>
        </div>
      </section>
    </template>
  </section>
</template>
