<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Input } from '@ui-sdk/vue/input'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listSettings, updateSetting } from '../../api'
import {
  disconnectCloud,
  getCloudStatus,
  startCloudConnect,
  syncCloudEntitlements,
  updateCloudSettings,
  type CloudEntitlementStatus,
} from '../../api/cloud'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import AdminSection from './AdminSection.vue'
import AdminSkeleton from './AdminSkeleton.vue'
import AdminToggle from './AdminToggle.vue'

const { t } = useI18n()
const status = ref<CloudEntitlementStatus | null>(null)
const isLoading = ref(true)
const isBusy = ref(false)
const isSavingSettings = ref(false)
const isSavingEndpoints = ref(false)
const cloudWebUrlInput = ref('')
const cloudApiUrlInput = ref('')
const flixerDbUrlInput = ref('')
const flixerDbSetting = ref<Record<string, unknown>>({})

const primaryButton = 'rounded bg-flixer-primary px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-flixer-primary/80 disabled:opacity-60'
const secondaryButton = 'rounded border border-flixer-border bg-flixer-background px-3 py-1.5 text-xs font-semibold text-flixer-text transition hover:bg-flixer-surface disabled:opacity-60'
const dangerButton = 'rounded bg-red-500/20 px-3 py-1.5 text-xs font-semibold text-red-200 transition hover:bg-red-500/30 disabled:opacity-60'

const activePlans = computed(() => status.value?.plans.filter((p) => p.active) ?? [])

const healthBadge = computed(() => {
  const s = status.value
  if (!s?.connected) return { label: t('admin.cloud.notConnected'), className: 'bg-flixer-surface text-flixer-muted' }
  if (s.stale) return { label: t('admin.cloud.statusStale'), className: 'bg-amber-500/20 text-amber-200' }
  if (s.lastError) return { label: t('admin.cloud.statusWarning'), className: 'bg-amber-500/20 text-amber-200' }
  return { label: t('admin.cloud.statusConnected'), className: 'bg-emerald-500/20 text-emerald-200' }
})

function formatDate(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString()
}

async function load() {
  isLoading.value = true
  try {
    const [settingsRes, cloudRes] = await Promise.all([
      catchError(listSettings()),
      catchError(getCloudStatus()),
    ])
    const [, settings] = settingsRes
    const [error, data] = cloudRes
    if (settings) {
      const storedDb = settings.find((s) => s.key === 'indexer_flixer_database')?.value
      if (storedDb && typeof storedDb === 'object' && !Array.isArray(storedDb)) {
        flixerDbSetting.value = storedDb as Record<string, unknown>
        flixerDbUrlInput.value = typeof flixerDbSetting.value.endpointUrl === 'string' ? flixerDbSetting.value.endpointUrl : ''
      }
    }
    if (error) {
      notify.error(describeRequestError(error, t('admin.cloud.loadFailed')))
    } else if (data) {
      status.value = data
      cloudWebUrlInput.value = data.cloudWebUrl
      cloudApiUrlInput.value = data.cloudApiUrl
    }
  } finally {
    isLoading.value = false
  }
}

async function connect() {
  isBusy.value = true
  try {
    const redirectUri = `${window.location.origin}/admin/cloud/callback`
    const [error, data] = await catchError(startCloudConnect(redirectUri))
    if (error) {
      notify.error(describeRequestError(error, t('admin.cloud.connectStartFailed')))
      return
    }
    if (data?.authorizeUrl) {
      window.location.assign(data.authorizeUrl)
    }
  } finally {
    isBusy.value = false
  }
}

async function syncNow() {
  isBusy.value = true
  try {
    const [error, data] = await catchError(syncCloudEntitlements())
    if (error) {
      notify.error(describeRequestError(error, t('admin.cloud.syncFailed')))
    } else if (data) {
      status.value = data
      if (data.lastError) {
        notify.error(data.lastError)
      } else {
        notify.success(t('admin.cloud.synced'))
      }
    }
  } finally {
    isBusy.value = false
  }
}

async function disconnect() {
  isBusy.value = true
  try {
    const [error, data] = await catchError(disconnectCloud())
    if (error) {
      notify.error(describeRequestError(error, t('admin.cloud.disconnectFailed')))
    } else if (data) {
      status.value = data
      notify.success(t('admin.cloud.disconnected'))
    }
  } finally {
    isBusy.value = false
  }
}

async function toggleAutoSync(enabled: boolean) {
  if (!status.value) return
  isSavingSettings.value = true
  try {
    const [error, data] = await catchError(updateCloudSettings({ autoSyncEnabled: enabled }))
    if (error) {
      notify.error(describeRequestError(error, t('admin.cloud.settingsSaveFailed')))
    } else if (data) {
      status.value = data
      notify.success(enabled ? t('admin.cloud.autoSyncEnabled') : t('admin.cloud.autoSyncDisabled'))
    }
  } finally {
    isSavingSettings.value = false
  }
}

async function saveEndpoints(reset = false) {
  isSavingEndpoints.value = true
  try {
    const payload = reset
      ? { cloudWebUrl: '', cloudApiUrl: '' }
      : { cloudWebUrl: cloudWebUrlInput.value.trim(), cloudApiUrl: cloudApiUrlInput.value.trim() }
    const nextDbSetting: Record<string, unknown> = { ...flixerDbSetting.value }
    if (reset || !flixerDbUrlInput.value.trim()) {
      delete nextDbSetting.endpointUrl
    } else {
      nextDbSetting.endpointUrl = flixerDbUrlInput.value.trim()
    }
    const [[error, data], [dbErr]] = await Promise.all([
      catchError(updateCloudSettings(payload)),
      catchError(updateSetting('indexer_flixer_database', nextDbSetting)),
    ])
    if (error || dbErr) {
      notify.error(describeRequestError(error ?? dbErr, t('admin.cloud.settingsSaveFailed')))
    } else if (data) {
      status.value = data
      cloudWebUrlInput.value = data.cloudWebUrl
      cloudApiUrlInput.value = data.cloudApiUrl
      flixerDbSetting.value = nextDbSetting
      flixerDbUrlInput.value = typeof nextDbSetting.endpointUrl === 'string' ? nextDbSetting.endpointUrl : ''
      notify.success(reset ? 'Cloud endpoints reset to defaults.' : 'Cloud endpoints saved.')
    }
  } finally {
    isSavingEndpoints.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="flex flex-col gap-6">
    <AdminSection
      :title="t('admin.cloud.connectionTitle')"
      :description="t('admin.cloud.connectionDescription')"
      icon="lucide:cloud"
    >
      <template #actions>
        <template v-if="status?.connected">
          <a
            :href="`${status.cloudWebUrl}/account`"
            target="_blank"
            rel="noopener noreferrer"
            :class="secondaryButton"
          >
            {{ t('admin.cloud.manageOnCloud') }}
          </a>
          <Button type="button" :class="secondaryButton" :disabled="isLoading || isBusy" @click="syncNow">
            {{ t('admin.cloud.syncNow') }}
          </Button>
          <Button type="button" :class="dangerButton" :disabled="isLoading || isBusy" @click="disconnect">
            {{ t('admin.cloud.disconnect') }}
          </Button>
        </template>
        <Button v-else type="button" :class="primaryButton" :disabled="isLoading || isBusy" @click="connect">
          {{ t('admin.cloud.connectAccount') }}
        </Button>
      </template>

      <AdminSkeleton v-if="isLoading" variant="fields" :rows="3" />

      <div v-else class="grid gap-4 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-3 rounded border border-flixer-border bg-flixer-background px-3 py-2.5">
          <div>
            <div class="font-semibold text-flixer-text">
              <template v-if="status?.connected">
                {{ status.account?.displayName || status.account?.email || t('admin.cloud.connectedAccountFallback') }}
              </template>
              <template v-else>
                {{ t('admin.cloud.notConnected') }}
              </template>
            </div>
            <div v-if="status?.connected && status.account?.email" class="text-flixer-muted">
              {{ status.account.email }}
            </div>
            <div v-else-if="!status?.connected" class="text-flixer-muted">
              {{ t('admin.cloud.notConnectedHint') }}
            </div>
          </div>
          <span class="rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide" :class="healthBadge.className">
            {{ healthBadge.label }}
          </span>
        </div>

        <div v-if="status?.lastError" class="flex flex-wrap items-center justify-between gap-2 rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-200">
          <span>{{ t('admin.cloud.lastSyncError', { error: status.lastError }) }}</span>
          <Button v-if="status.connected" type="button" :class="secondaryButton" :disabled="isBusy" @click="syncNow">
            {{ t('admin.cloud.retrySync') }}
          </Button>
        </div>

        <div class="grid gap-3 sm:grid-cols-2">
          <div class="rounded border border-flixer-border bg-flixer-background px-3 py-2">
            <div class="text-flixer-muted">{{ t('admin.cloud.instanceId') }}</div>
            <div class="mt-0.5 truncate font-mono text-[11px] text-flixer-text">
              {{ status?.instanceId || t('admin.cloud.generatedOnFirstConnect') }}
            </div>
          </div>
          <div class="rounded border border-flixer-border bg-flixer-background px-3 py-2">
            <div class="text-flixer-muted">{{ t('admin.cloud.linkId') }}</div>
            <div class="mt-0.5 truncate font-mono text-[11px] text-flixer-text">
              {{ status?.linkId || '—' }}
            </div>
          </div>
        </div>
      </div>
    </AdminSection>

    <AdminSection
      :title="t('admin.cloud.membershipsTitle')"
      :description="t('admin.cloud.membershipsDescription')"
      icon="lucide:badge-check"
    >
      <template #actions>
        <a
          v-if="status?.cloudWebUrl"
          :href="`${status.cloudWebUrl}/memberships`"
          target="_blank"
          rel="noopener noreferrer"
          :class="secondaryButton"
        >
          {{ t('admin.cloud.viewPlans') }}
        </a>
      </template>

      <AdminSkeleton v-if="isLoading" variant="fields" :rows="2" />

      <div v-else-if="!status?.connected" class="text-xs text-flixer-muted">
        {{ t('admin.cloud.connectToView') }}
      </div>

      <div v-else class="grid gap-4 text-xs">
        <div class="rounded border border-flixer-border bg-flixer-background px-3 py-2.5">
          <div class="font-semibold text-flixer-text">{{ t('admin.cloud.activeEntitlements') }}</div>
          <p v-if="activePlans.length === 0" class="mt-1 text-flixer-muted">
            {{ t('admin.cloud.noActiveEntitlements') }}
          </p>
          <div v-else class="mt-2 flex flex-wrap gap-2">
            <span
              v-for="plan in activePlans"
              :key="plan.id"
              class="rounded border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200"
            >
              {{ plan.name }} ({{ plan.id }})
            </span>
          </div>
        </div>

        <div v-if="status.features?.length" class="rounded border border-flixer-border bg-flixer-background px-3 py-2.5">
          <div class="font-semibold text-flixer-text">Unlocked Features</div>
          <div class="mt-2 flex flex-wrap gap-2">
            <span
              v-for="feature in status.features"
              :key="feature"
              class="rounded border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200"
            >
              {{ feature }}
            </span>
          </div>
        </div>

        <div v-if="status.plans.length > 0">
          <div class="mb-2 font-semibold text-flixer-text">{{ t('admin.cloud.allSyncedPlans') }}</div>
          <ul class="grid gap-2">
            <li
              v-for="plan in status.plans"
              :key="plan.id"
              class="flex flex-wrap items-center justify-between gap-2 rounded border border-flixer-border bg-flixer-background px-3 py-2.5"
            >
              <div>
                <span class="font-semibold text-flixer-text">{{ plan.name }}</span>
                <span class="ml-2 font-mono text-[11px] text-flixer-muted">{{ plan.id }}</span>
                <div class="mt-0.5 text-flixer-muted">
                  {{ plan.kind === 'one_time' ? t('admin.cloud.oneTimePass') : t('admin.cloud.subscription') }}
                  <template v-if="plan.currentPeriodEnd">
                    · {{ plan.cancelAtPeriodEnd ? t('admin.cloud.ends') : t('admin.cloud.renews') }} {{ formatDate(plan.currentPeriodEnd) }}
                  </template>
                </div>
              </div>
              <span
                class="rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
                :class="plan.active ? 'bg-emerald-500/20 text-emerald-200' : 'bg-flixer-surface text-flixer-muted'"
              >
                {{ plan.status }}
              </span>
            </li>
          </ul>
        </div>
      </div>
    </AdminSection>

    <AdminSection
      :title="t('admin.cloud.syncBehaviorTitle')"
      :description="t('admin.cloud.syncBehaviorDescription')"
      icon="lucide:refresh-cw"
    >
      <AdminSkeleton v-if="isLoading" variant="fields" :rows="2" />

      <div v-else class="grid gap-4 text-xs">
        <AdminToggle
          :model-value="status?.autoSyncEnabled ?? true"
          :disabled="isSavingSettings"
          :label="t('admin.cloud.autoSyncToggle')"
          @update:model-value="toggleAutoSync"
        />
        <div class="grid gap-3 sm:grid-cols-3">
          <div class="rounded border border-flixer-border bg-flixer-background px-3 py-2">
            <div class="text-flixer-muted">{{ t('admin.cloud.lastSuccessfulSync') }}</div>
            <div class="mt-0.5 text-flixer-text">{{ formatDate(status?.syncedAt ?? null) }}</div>
          </div>
          <div class="rounded border border-flixer-border bg-flixer-background px-3 py-2">
            <div class="text-flixer-muted">{{ t('admin.cloud.lastSyncAttempt') }}</div>
            <div class="mt-0.5 text-flixer-text">{{ formatDate(status?.lastSyncAttemptAt ?? null) }}</div>
          </div>
          <div class="rounded border border-flixer-border bg-flixer-background px-3 py-2">
            <div class="text-flixer-muted">{{ t('admin.cloud.offlineGracePeriod') }}</div>
            <div class="mt-0.5 text-flixer-text">{{ t('admin.cloud.graceDays', { days: status?.gracePeriodDays ?? 7 }) }}</div>
          </div>
        </div>
      </div>
    </AdminSection>

    <AdminSection
      title="Cloud Endpoints"
      description="Override the Flixer Cloud web and API URLs used by this server. Custom endpoints must use Flixer's signed entitlements key."
      icon="lucide:globe"
    >
      <AdminSkeleton v-if="isLoading" variant="fields" :rows="2" />

      <div v-else class="grid gap-4 text-xs">
        <div class="grid gap-3 sm:grid-cols-3">
          <div class="space-y-1.5">
            <label class="block font-medium text-flixer-text">Flixer Cloud Web URL</label>
            <Input
              v-model="cloudWebUrlInput"
              placeholder="https://cloud.flixer.dev"
              :disabled="isSavingEndpoints"
            />
          </div>
          <div class="space-y-1.5">
            <label class="block font-medium text-flixer-text">Flixer Cloud API URL</label>
            <Input
              v-model="cloudApiUrlInput"
              placeholder="https://cloud.flixer.dev/api"
              :disabled="isSavingEndpoints"
            />
          </div>
          <div class="space-y-1.5">
            <label class="block font-medium text-flixer-text">Custom Flixer Database URL (optional)</label>
            <Input
              v-model="flixerDbUrlInput"
              placeholder="https://cloud.flixer.dev/api"
              :disabled="isSavingEndpoints"
            />
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button type="button" :class="primaryButton" :disabled="isSavingEndpoints" @click="saveEndpoints(false)">
            {{ isSavingEndpoints ? 'Saving…' : 'Save endpoints' }}
          </Button>
          <Button type="button" :class="secondaryButton" :disabled="isSavingEndpoints" @click="saveEndpoints(true)">
            Reset to defaults
          </Button>
        </div>
      </div>
    </AdminSection>
  </div>
</template>
