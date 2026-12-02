<script setup lang="ts">
import { Input } from '@ui-sdk/vue/input'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import UiButton from '../ui/UiButton.vue'
import { useI18n } from 'vue-i18n'
import { applyUpdates, getUpdateStatus, listSettings, setUpdateChannel, updateSetting, type SettingRequestValue, type UpdateChannel, type UpdateComponent, type UpdateStatus } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import { version as webSourceVersion } from '../../../package.json'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'
import StatusPill from './StatusPill.vue'
import { confirmAction } from '../../composables/confirm'
import { useMaintenanceMode } from '../../composables/useMaintenanceMode'
import { useUpdateOverlay, type ExtendedUpdateRun } from '../../composables/useUpdateOverlay'

const POLL_MS = 4000

const { t, locale } = useI18n()
const { enterMaintenance } = useMaintenanceMode()
const { syncRun, openOverlay, startEmulation } = useUpdateOverlay()
const isDev = import.meta.env.DEV

const status = ref<UpdateStatus | null>(null)
const isChecking = ref(false)
const isApplying = ref(false)
const isSwitchingChannel = ref(false)
const checkEnabled = ref(true)
const autoUpdate = ref(false)
const maintenanceMode = ref(false)
const updaterUrl = ref('')
const savedUrl = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
let unmounted = false

const running = computed(() => status.value?.run?.status === 'running')
const canUpdate = computed(() => Boolean(status.value?.canApply) && (status.value?.updatesAvailable ?? 0) > 0 && !running.value && !isApplying.value)
const components = computed(() => (status.value?.components ?? []).map((component) =>
  import.meta.env.DEV && status.value?.updaterMode === 'development' && component.id === 'web' && !component.reachable
    ? { ...component, installed: `${webSourceVersion}-dev`, reachable: true, updateAvailable: false }
    : component,
))

const inputClass = 'w-full h-11 rounded border border-flixer-border bg-flixer-surface/50 px-3.5 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60'

function isManagedVersion(value: string | null | undefined) {
  return /^(?:v?\d+\.\d+\.\d+(?:\+dev\.\d+\.[0-9a-f]{7,40})?|dev-[0-9a-f]{7,40})$/.test(value ?? '')
}

function tone(component: UpdateComponent) {
  if (!component.reachable) return 'bad'
  if (!component.latest) return 'warn'
  if (!isManagedVersion(component.installed)) return 'neutral'
  return component.updateAvailable ? 'warn' : 'good'
}

function label(component: UpdateComponent) {
  if (!component.reachable) return t('admin.updates.versionUnavailable')
  if (!component.latest) return t('admin.updates.latestUnavailable')
  if (!isManagedVersion(component.installed)) return t('admin.updates.developmentVersion')
  return component.updateAvailable ? t('admin.updates.available') : t('admin.updates.upToDate')
}

function formatTime(iso: string | null) {
  return iso ? new Date(iso).toLocaleString(locale.value, { dateStyle: 'medium', timeStyle: 'short' }) : t('admin.updates.never')
}

function formatSize(bytes: number) {
  return bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

// While an update runs the API restarts, so polling must keep going through failed requests.
function schedulePoll() {
  clearTimeout(timer)
  if (unmounted || !running.value) return
  timer = setTimeout(async () => {
    await load(false, true)
    schedulePoll()
  }, POLL_MS)
}

async function load(refresh = false, quiet = false) {
  const [error, result] = await catchError(getUpdateStatus(refresh))
  if (error) {
    if (!quiet) notify.error(describeRequestError(error))
    return false
  } else {
    status.value = result
    syncRun((result.run as ExtendedUpdateRun | null) ?? null)
    return true
  }
}

async function check() {
  isChecking.value = true
  const loaded = await load(true)
  isChecking.value = false
  if (loaded && status.value?.updatesAvailable === 0) {
    const complete = status.value.components.every((component) =>
      component.reachable && component.latest && isManagedVersion(component.installed),
    )
    if (complete) notify.success(t('admin.updates.allCurrent'))
    else notify.info(t('admin.updates.checkIncomplete'))
  }
}

async function switchChannel(channel: UpdateChannel) {
  if (isSwitchingChannel.value || status.value?.channel === channel) return
  isSwitchingChannel.value = true
  try {
    const [error, result] = await catchError(setUpdateChannel(channel))
    if (error) {
      notify.error(describeRequestError(error))
      return
    }
    if (result.warning) {
      notify.info(result.warning)
    } else {
      notify.success(`Switched update channel to ${channel}.`)
    }
    await load(true)
  } finally {
    isSwitchingChannel.value = false
  }
}

async function updateAll() {
  if (!(await confirmAction(t('admin.updates.confirm'), {}))) return
  isApplying.value = true
  try {
    const [error] = await catchError(applyUpdates())
    if (error) {
      notify.error(describeRequestError(error))
    } else {
      notify.success(t('admin.updates.started'))
      openOverlay()
      await load(false, true)
      schedulePoll()
    }
  } finally {
    isApplying.value = false
  }
}

async function save(key: string, value: SettingRequestValue, revert: () => void) {
  const [error] = await catchError(updateSetting(key, value))
  if (error) {
    revert()
    notify.error(describeRequestError(error))
  }
}

function setCheck(value: boolean) {
  const previous = checkEnabled.value
  checkEnabled.value = value
  void save('updates_check_enabled', value, () => (checkEnabled.value = previous))
}

function setAuto(value: boolean) {
  const previous = autoUpdate.value
  autoUpdate.value = value
  void save('updates_auto_update', value, () => (autoUpdate.value = previous))
}

function setMaintenanceMode(value: boolean) {
  const previous = maintenanceMode.value
  maintenanceMode.value = value
  void save('maintenance_mode', value, () => (maintenanceMode.value = previous))
}

async function saveUrl() {
  const [error] = await catchError(updateSetting('updates_updater_url', updaterUrl.value.trim()))
  if (error) {
    notify.error(describeRequestError(error))
  } else {
    savedUrl.value = updaterUrl.value.trim()
    notify.success(t('admin.updates.settings.save'))
  }
}

onMounted(async () => {
  await load(false)
  schedulePoll()
  const [error, settings] = await catchError(listSettings())
  if (error) {
    notify.error(describeRequestError(error))
  } else {
    const value = (key: string) => settings.find((setting) => setting.key === key)?.value
    checkEnabled.value = value('updates_check_enabled') !== false
    autoUpdate.value = value('updates_auto_update') === true
    maintenanceMode.value = value('maintenance_mode') === true
    const url = value('updates_updater_url')
    updaterUrl.value = savedUrl.value = typeof url === 'string' ? url : ''
  }
})

onBeforeUnmount(() => {
  unmounted = true
  clearTimeout(timer)
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <AdminSection :title="t('admin.updates.title')" :description="t('admin.updates.description')" icon="lucide:download-cloud">
      <template #actions>
        <UiButton v-if="status?.run" type="button" variant="secondary" size="sm" @click="openOverlay">
          {{ t('admin.updates.viewProgress') }}
        </UiButton>
        <UiButton type="button" variant="secondary" size="sm" :disabled="isChecking || running" @click="check">
          {{ isChecking ? t('admin.updates.checking') : t('admin.updates.check') }}
        </UiButton>
        <UiButton type="button" variant="primary" size="sm" :disabled="!canUpdate" @click="updateAll">
          {{ running || isApplying ? t('admin.updates.updating') : t('admin.updates.updateAll') }}
        </UiButton>
      </template>

      <div v-if="status" class="mb-4 border-b border-flixer-border pb-4 text-sm">
        <div v-if="status.betaEntitled" class="flex items-center justify-between gap-3">
          <div>
            <span class="font-medium">Update channel</span>
            <p class="text-xs text-flixer-muted">
              Choose between public releases (Stable) or private dev builds (Beta).
            </p>
          </div>
          <div class="flex shrink-0 gap-1.5">
            <UiButton
              type="button"
              size="xs"
              :variant="(status.channel ?? 'stable') === 'stable' ? 'primary' : 'secondary'"
              :disabled="isSwitchingChannel || running"
              @click="switchChannel('stable')"
            >
              Stable
            </UiButton>
            <UiButton
              type="button"
              size="xs"
              :variant="status.channel === 'beta' ? 'primary' : 'secondary'"
              :disabled="isSwitchingChannel || running"
              @click="switchChannel('beta')"
            >
              Beta
            </UiButton>
          </div>
        </div>
        <div v-else class="flex flex-wrap items-center justify-between gap-3 rounded border border-flixer-border bg-flixer-background px-3.5 py-2.5">
          <div>
            <span class="font-medium text-flixer-text">Want early access to Beta builds?</span>
            <p class="mt-0.5 text-xs text-flixer-muted">
              Link this server in Flixer Cloud, connect your GitHub account, and enroll in the Beta Program at
              <a href="https://flixer.dev/account" target="_blank" rel="noopener noreferrer" class="text-flixer-primary underline">flixer.dev/account</a>, then sync entitlements.
            </p>
          </div>
          <RouterLink
            to="/admin?tab=cloud"
            class="inline-flex h-7 shrink-0 items-center rounded border border-white/15 bg-white/10 px-2.5 text-xs font-semibold text-white transition hover:bg-white/15"
          >
            Flixer Cloud
          </RouterLink>
        </div>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead class="text-xs uppercase tracking-wide text-flixer-muted">
            <tr>
              <th class="py-2 pr-4 font-medium">{{ t('admin.updates.component') }}</th>
              <th class="py-2 pr-4 font-medium">{{ t('admin.updates.installed') }}</th>
              <th class="py-2 pr-4 font-medium">{{ t('admin.updates.latest') }}</th>
              <th class="py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-flixer-border">
            <tr v-for="component in components" :key="component.id">
              <td class="py-2.5 pr-4 font-medium">{{ component.label }}</td>
              <td class="py-2.5 pr-4 font-mono text-xs">{{ component.installed ?? '—' }}</td>
              <td class="py-2.5 pr-4 font-mono text-xs">{{ component.latest ?? '—' }}</td>
              <td class="py-2.5 text-right">
                <StatusPill :tone="tone(component)">{{ label(component) }}</StatusPill>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="status" class="mt-3 text-xs text-flixer-muted">{{ t('admin.updates.lastChecked', { time: formatTime(status.lastCheckedAt) }) }}</p>
      <p v-if="status?.channelDowngradeWarning" class="mt-3 rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{{ status.channelDowngradeWarning }}</p>
      <p v-if="status?.updaterMode === 'development'" class="mt-3 rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{{ t('admin.updates.developmentMode') }}</p>
      <p v-else-if="status && !status.canApply" class="mt-3 rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{{ t('admin.updates.notConfigured') }}</p>
      <p v-else-if="status && !status.updaterReachable" class="mt-3 rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{{ t('admin.updates.unreachable') }}</p>

      <div v-if="isDev || status?.updaterMode === 'development'" class="mt-3 flex flex-wrap items-center gap-2 rounded border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs">
        <span class="font-medium text-flixer-muted">{{ t('admin.updates.devTools') }}</span>
        <UiButton type="button" variant="secondary" size="xs" @click="startEmulation(false)">
          {{ t('admin.updates.simulateUpdate') }}
        </UiButton>
        <UiButton type="button" variant="secondary" size="xs" @click="startEmulation(true)">
          {{ t('admin.updates.simulateRollback') }}
        </UiButton>
        <UiButton type="button" variant="secondary" size="xs" @click="enterMaintenance(true)">
          {{ t('admin.updates.previewMaintenance') }}
        </UiButton>
      </div>

      <div v-if="status?.run" class="mt-4 rounded border px-3 py-2 text-sm" :class="status.run.status === 'failed' || status.run.status === 'rollback_failed' ? 'border-red-500/40 bg-red-500/10' : status.run.status === 'rolled_back' ? 'border-amber-500/40 bg-amber-500/10' : status.run.status === 'running' ? 'border-flixer-accent/40 bg-flixer-accent/10' : 'border-emerald-500/30 bg-emerald-500/10'">
        <p v-if="status.run.status === 'running'">{{ t('admin.updates.run.running') }} {{ t(`admin.updates.run.steps.${status.run.step.split(':')[0]}`, { component: status.run.step.split(':')[1] ?? '' }) }}</p>
        <p v-else-if="status.run.status === 'succeeded'">{{ t('admin.updates.run.succeeded') }}</p>
        <p v-else-if="status.run.status === 'rolled_back'">{{ t('admin.updates.run.rolledBack', { error: status.run.error ?? '' }) }}</p>
        <p v-else-if="status.run.status === 'rollback_failed'">{{ t('admin.updates.run.rollbackFailed', { error: status.run.error ?? '' }) }}</p>
        <p v-else>{{ t('admin.updates.run.failed', { error: status.run.error ?? '' }) }}</p>
        <p v-if="status.run.backup" class="mt-1 text-xs text-flixer-muted">{{ t('admin.updates.run.backup', { name: status.run.backup }) }}</p>
      </div>
    </AdminSection>

    <AdminSection :title="t('admin.updates.settings.title')" icon="lucide:sliders-horizontal">
      <div class="flex max-w-xl flex-col gap-4">
        <div class="flex flex-col divide-y divide-flixer-border">
          <AdminToggle :model-value="checkEnabled" :label="t('admin.updates.settings.check')" :description="t('admin.updates.settings.checkHelp')" @update:model-value="setCheck" />
          <AdminToggle :model-value="autoUpdate" :label="t('admin.updates.settings.auto')" :description="t('admin.updates.settings.autoHelp')" @update:model-value="setAuto" />
          <AdminToggle :model-value="maintenanceMode" :label="t('admin.updates.settings.maintenance')" :description="t('admin.updates.settings.maintenanceHelp')" @update:model-value="setMaintenanceMode" />
        </div>
        <form class="flex flex-col gap-1 text-sm" @submit.prevent="saveUrl">
          <label for="updater-url">{{ t('admin.updates.settings.url') }}</label>
          <div class="flex gap-2">
            <Input id="updater-url" v-model="updaterUrl" placeholder="http://flixer-updater:8093" :class="inputClass" />
            <UiButton type="submit" variant="primary" size="sm" class="shrink-0" :disabled="updaterUrl.trim() === savedUrl">{{ t('admin.updates.settings.save') }}</UiButton>
          </div>
          <span class="text-xs text-flixer-muted">{{ t('admin.updates.settings.urlHelp') }}</span>
        </form>
      </div>
    </AdminSection>

    <AdminSection :title="t('admin.updates.backups.title')" :description="t('admin.updates.backups.help')" icon="lucide:archive">
      <p v-if="!status?.backups.length" class="text-sm text-flixer-muted">{{ t('admin.updates.backups.empty') }}</p>
      <ul v-else class="divide-y divide-flixer-border text-sm">
        <li v-for="backup in status.backups" :key="backup.name" class="flex items-center justify-between gap-3 py-2">
          <span class="truncate font-mono text-xs">{{ backup.name }}</span>
          <span class="shrink-0 text-xs text-flixer-muted">{{ formatSize(backup.sizeBytes) }} · {{ formatTime(backup.createdAt) }}</span>
        </li>
      </ul>
    </AdminSection>
  </div>
</template>
