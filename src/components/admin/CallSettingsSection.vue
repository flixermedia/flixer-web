<script setup lang="ts">
import { Input } from '@ui-sdk/vue/input'
import { Textarea } from '@ui-sdk/vue/textarea'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import UiButton from '../ui/UiButton.vue'
import { listSettings, updateSetting } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiPasswordInput from '../ui/UiPasswordInput.vue'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'

const { t } = useI18n()
const enabled = ref(false)
const relayOnly = ref(false)
const stunUrls = ref('')
const turnUrls = ref('')
const turnSecret = ref('')
const turnUsername = ref('')
const secretStored = ref(false)
const loading = ref(true)
const saving = ref(false)

const toLines = (value: unknown) => (Array.isArray(value) ? value.join('\n') : '')
const fromLines = (value: string) => value.split('\n').map((line) => line.trim()).filter(Boolean)

onMounted(async () => {
  const [error, settings] = await catchError(listSettings())
  loading.value = false
  if (error) {
    notify.error(describeRequestError(error, t('admin.communications.calls.loadError')))
    return
  }
  const value = (key: string) => settings.find((setting) => setting.key === key)?.value
  enabled.value = value('calls_enabled') === true
  relayOnly.value = value('calls_relay_only') === true
  stunUrls.value = toLines(value('calls_stun_urls'))
  turnUrls.value = toLines(value('calls_turn_urls'))
  const username = value('calls_turn_username')
  turnUsername.value = typeof username === 'string' ? username : ''
  secretStored.value = typeof value('calls_turn_secret') === 'string' && value('calls_turn_secret') !== ''
})

async function saveToggle(key: 'calls_enabled' | 'calls_relay_only', current: boolean, apply: (value: boolean) => void, value: boolean) {
  if (value === current || saving.value) return
  saving.value = true
  const [error] = await catchError(updateSetting(key, value))
  saving.value = false
  if (error) {
    notify.error(describeRequestError(error, t('admin.communications.calls.saveError')))
    return
  }
  apply(value)
}

async function saveServers() {
  saving.value = true
  const [error] = await catchError(
    Promise.all([
      updateSetting('calls_stun_urls', fromLines(stunUrls.value)),
      updateSetting('calls_turn_urls', fromLines(turnUrls.value)),
      updateSetting('calls_turn_username', turnUsername.value.trim()),
      ...(turnSecret.value ? [updateSetting('calls_turn_secret', turnSecret.value)] : []),
    ]),
  )
  saving.value = false
  if (error) {
    notify.error(describeRequestError(error, t('admin.communications.calls.saveError')))
    return
  }
  if (turnSecret.value) secretStored.value = true
  turnSecret.value = ''
  notify.success(t('admin.communications.calls.saved'))
}

async function clearSecret() {
  saving.value = true
  const [error] = await catchError(updateSetting('calls_turn_secret', ''))
  saving.value = false
  if (error) {
    notify.error(describeRequestError(error, t('admin.communications.calls.saveError')))
    return
  }
  secretStored.value = false
  notify.success(t('admin.communications.calls.saved'))
}
</script>

<template>
  <AdminSection :title="t('admin.communications.calls.title')" :description="t('admin.communications.calls.description')" icon="lucide:phone-call">
    <template #actions>
      <UiButton v-if="!loading" type="button" variant="primary" size="xs" :disabled="saving" @click="saveServers">{{ t('admin.communications.calls.save') }}</UiButton>
    </template>

    <p v-if="loading" class="text-sm text-flixer-muted" role="status">{{ t('common.loading') }}</p>
    <div v-else class="space-y-4">
      <div class="divide-y divide-flixer-border/40 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
        <div class="pb-3">
          <AdminToggle :model-value="enabled" :disabled="saving" :label="t('admin.communications.calls.enable')" :description="t('admin.communications.calls.enableDescription')" @update:model-value="saveToggle('calls_enabled', enabled, (value) => (enabled = value), $event)" />
        </div>
        <div class="pt-3">
          <AdminToggle :model-value="relayOnly" :disabled="saving" :label="t('admin.communications.calls.relayOnly')" :description="t('admin.communications.calls.relayOnlyDescription')" @update:model-value="saveToggle('calls_relay_only', relayOnly, (value) => (relayOnly = value), $event)" />
        </div>
      </div>

      <div class="space-y-4 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
        <div class="grid gap-4 md:grid-cols-2">
          <label class="block text-xs font-medium text-flixer-muted">
            {{ t('admin.communications.calls.stunLabel') }}
            <Textarea v-model="stunUrls" rows="2" class="mt-1.5 min-h-0 w-full resize-y rounded-lg border border-flixer-border/80 bg-flixer-surface/60 p-2.5 font-mono text-xs text-flixer-text outline-none focus:border-flixer-accent/60" spellcheck="false" />
          </label>
          <label class="block text-xs font-medium text-flixer-muted">
            {{ t('admin.communications.calls.turnLabel') }}
            <Textarea v-model="turnUrls" rows="2" class="mt-1.5 min-h-0 w-full resize-y rounded-lg border border-flixer-border/80 bg-flixer-surface/60 p-2.5 font-mono text-xs text-flixer-text outline-none focus:border-flixer-accent/60" spellcheck="false" />
          </label>
          <label class="block text-xs font-medium text-flixer-muted">
            {{ t('admin.communications.calls.usernameLabel') }}
            <Input v-model="turnUsername" autocomplete="off" class="mt-1.5 h-10 w-full rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-xs text-flixer-text outline-none focus:border-flixer-accent/60" :placeholder="t('admin.communications.calls.usernameAuto')" />
          </label>
          <div>
            <UiPasswordInput
              v-model="turnSecret"
              :label="t('admin.communications.calls.secretLabel')"
              auto-complete="new-password"
              :placeholder="secretStored ? t('admin.communications.calls.secretStored') : t('admin.communications.calls.secretAuto')"
            />
            <button v-if="secretStored" type="button" class="mt-1.5 text-xs text-flixer-accent hover:underline" :disabled="saving" @click="clearSecret">{{ t('admin.communications.calls.secretClear') }}</button>
          </div>
        </div>
        <p class="text-xs text-flixer-muted">{{ t('admin.communications.calls.urlsHint') }} {{ t('admin.communications.calls.turnHint') }}</p>
      </div>
    </div>
  </AdminSection>
</template>
