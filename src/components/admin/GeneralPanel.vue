<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Input } from '@ui-sdk/vue/input'
import { reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { clearAccessToken } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { resetSetup } from '../../setup/setupApi'
import { resetSetupGate } from '../../setup/setupGate'
import { catchError } from '../../utils/catchError'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'
import ErrorMonitoringSection from './ErrorMonitoringSection.vue'
import ServerSettingsSection from './ServerSettingsSection.vue'

const { t } = useI18n()
const router = useRouter()

const form = reactive({
  notifyNewUser: true,
  notifyTaskFail: true,
})

const resetOpen = ref(false)
const keepCache = ref(true)
const wipeDatabase = ref(false)
const confirmText = ref('')
const resetting = ref(false)

async function performReset() {
  if (confirmText.value.trim() !== 'RESET' || resetting.value) return
  resetting.value = true
  try {
    const [err] = await catchError(resetSetup(keepCache.value, wipeDatabase.value))
    if (err) {
      notify.error(describeRequestError(err, t('admin.general.resetSetupFailed')))
      return
    }
    if (wipeDatabase.value) {
      clearAccessToken()
    }
    resetSetupGate()
    notify.success(t('admin.general.resetSetupDone'))
    await router.replace({ name: 'setup' })
  } finally {
    resetting.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <ServerSettingsSection />

    <AdminSection :title="t('admin.general.notificationsTitle')" :description="t('admin.general.notificationsDescription')" icon="lucide:bell">
      <div class="divide-y divide-flixer-border/40 rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4">
        <AdminToggle v-model="form.notifyNewUser" :label="t('admin.general.newUserAwaitingApproval')" />
        <AdminToggle v-model="form.notifyTaskFail" :label="t('admin.general.scheduledTaskFailed')" />
      </div>
    </AdminSection>

    <ErrorMonitoringSection />

    <AdminSection :title="t('admin.general.dangerZoneTitle')" :description="t('admin.general.dangerZoneDescription')" icon="lucide:triangle-alert">
      <div class="flex flex-wrap gap-2">
        <Button type="button" class="rounded bg-red-500/20 px-4 py-1.5 text-xs font-semibold text-red-200 transition hover:bg-red-500/30">{{ t('admin.general.clearMetadataCache') }}</Button>
        <Button type="button" class="rounded bg-red-500/20 px-4 py-1.5 text-xs font-semibold text-red-200 transition hover:bg-red-500/30">{{ t('admin.general.resetPlaybackHistory') }}</Button>
        <Button type="button" class="rounded border border-red-500/40 bg-red-500/20 px-4 py-1.5 text-xs font-semibold text-red-200 transition hover:bg-red-500/30" @click="resetOpen = !resetOpen">{{ t('admin.general.resetSetupButton') }}</Button>
      </div>

      <div v-if="resetOpen" class="mt-4 flex flex-col gap-3 rounded-lg border border-red-500/30 bg-red-500/5 p-4">
        <p class="text-xs leading-5 text-flixer-muted">{{ t('admin.general.resetSetupDescription') }}</p>
        <AdminToggle v-model="keepCache" :label="t('admin.general.resetSetupKeepCache')" />
        <p class="text-[11px] text-flixer-muted">{{ keepCache ? t('admin.general.resetSetupKeepCacheHint') : t('admin.general.resetSetupClearCacheHint') }}</p>
        <AdminToggle v-model="wipeDatabase" :label="t('admin.general.resetSetupWipeDatabase')" />
        <p class="text-[11px]" :class="wipeDatabase ? 'text-red-300' : 'text-flixer-muted'">{{ wipeDatabase ? t('admin.general.resetSetupWipeDatabaseHint') : t('admin.general.resetSetupKeepDatabaseHint') }}</p>
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            v-model="confirmText"
            :placeholder="t('admin.general.resetSetupConfirmPlaceholder')"
            autocomplete="off"
            spellcheck="false"
            class="h-9 max-w-xs rounded border border-flixer-border bg-flixer-surface/60 px-3 text-xs text-flixer-text outline-none focus:border-red-400"
          />
          <div class="flex gap-2">
            <Button
              type="button"
              class="h-9 rounded bg-red-600 px-4 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
              :disabled="confirmText.trim() !== 'RESET' || resetting"
              @click="void performReset()"
            >
              {{ resetting ? t('setup.working') : t('admin.general.resetSetupConfirm') }}
            </Button>
            <Button type="button" class="h-9 rounded border border-flixer-border bg-transparent px-3 text-xs font-semibold text-flixer-muted hover:text-flixer-text" :disabled="resetting" @click="resetOpen = false">
              {{ t('common.cancel') }}
            </Button>
          </div>
        </div>
      </div>
    </AdminSection>
  </div>
</template>
