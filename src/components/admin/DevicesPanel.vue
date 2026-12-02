<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { listApiKeys, listDevices, revokeApiKey, signOutDevice, type AdminDevice, type ApiKeyInfo } from '../../api'
import { confirmAction } from '../../composables/confirm'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import { useLiveTopic } from '../../composables/useLive'
import UiButton from '../ui/UiButton.vue'
import AdminSection from './AdminSection.vue'
import CreateApiKeyModal from './CreateApiKeyModal.vue'
import EditApiKeyModal from './EditApiKeyModal.vue'
import StatusPill from './StatusPill.vue'

const { t, locale } = useI18n()

withDefaults(defineProps<{ part?: 'devices' | 'keys' }>(), { part: undefined })

const devices = ref<AdminDevice[]>([])
const apiKeys = ref<ApiKeyInfo[]>([])
const devicesError = ref('')
const keysError = ref('')
const signingOutId = ref<string | null>(null)
const revokingId = ref<string | null>(null)

async function loadDevices() {
  const [error, result] = await catchError(listDevices())
  if (error) {
    devicesError.value = describeRequestError(error, t('admin.devices.loadError'))
  } else {
    devices.value = result
    devicesError.value = ''
  }
}

async function loadKeys() {
  const [error, result] = await catchError(listApiKeys())
  if (error) {
    keysError.value = describeRequestError(error, t('admin.devices.keysLoadError'))
  } else {
    apiKeys.value = result
    keysError.value = ''
  }
}

async function signOut(device: AdminDevice) {
  if (!(await confirmAction(t('admin.devices.confirmSignOut', { device: `${device.app} · ${device.device}`, name: device.user.displayName }), { danger: true }))) return
  signingOutId.value = device.id
  try {
    const [error] = await catchError(signOutDevice(device.id))
    if (error) notify.error(describeRequestError(error, t('admin.devices.signOutError')))
    else notify.success(t('admin.devices.signOutSuccess'))
  } finally {
    signingOutId.value = null
    await loadDevices()
  }
}

async function openCreateKey() {
  const created = await openModal<boolean>(CreateApiKeyModal).catch(() => false)
  if (created) await loadKeys()
}

async function openEditKey(key: ApiKeyInfo) {
  const updated = await openModal<boolean>(EditApiKeyModal, { props: { apiKey: key } }).catch(() => false)
  if (updated) await loadKeys()
}

function isExpired(key: ApiKeyInfo): boolean {
  return Boolean(key.expiresAt && new Date(key.expiresAt).getTime() <= Date.now())
}

function isFullAccess(key: ApiKeyInfo): boolean {
  return !key.scopes || key.scopes.length === 0 || key.scopes.includes('*')
}

async function revoke(key: ApiKeyInfo) {
  if (!(await confirmAction(t('admin.devices.confirmRevoke', { name: key.name }), { danger: true }))) return
  revokingId.value = key.id
  try {
    const [error] = await catchError(revokeApiKey(key.id))
    if (error) notify.error(describeRequestError(error, t('admin.devices.revokeError')))
    else notify.success(t('admin.devices.revokeSuccess'))
  } finally {
    revokingId.value = null
    await loadKeys()
  }
}

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
]

function relativeTime(iso: string | null) {
  if (!iso) return t('admin.devices.never')
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000
  if (Math.abs(seconds) < 60) return t('admin.devices.justNow')
  const [unit, size] = UNITS.find(([, s]) => Math.abs(seconds) >= s) ?? UNITS[2]
  return new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' }).format(Math.round(seconds / size), unit)
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(locale.value, { dateStyle: 'medium' })

onMounted(() => {
  void loadDevices()
  void loadKeys()
})

const liveDevices = useLiveTopic<AdminDevice[]>('devices')
watch(liveDevices.data, (value) => {
  if (value) devices.value = value
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <AdminSection v-if="part !== 'keys'" :title="t('admin.devices.title')" :description="t('admin.devices.description')" icon="lucide:monitor-smartphone">
      <template #actions>
        <StatusPill tone="accent">{{ devices.length }}</StatusPill>
      </template>

      <p v-if="devicesError" role="alert" class="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ devicesError }}</p>
      <div class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
        <table class="w-full min-w-160 border-collapse text-left text-xs">
          <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
            <tr>
              <th class="px-4 py-2.5 font-semibold">{{ t('admin.devices.device') }}</th>
              <th class="px-3 py-2.5 font-semibold">{{ t('admin.devices.app') }}</th>
              <th class="px-3 py-2.5 font-semibold">{{ t('admin.devices.user') }}</th>
              <th class="px-3 py-2.5 font-semibold">{{ t('admin.devices.ipAddress') }}</th>
              <th class="px-3 py-2.5 font-semibold">{{ t('admin.devices.lastSeen') }}</th>
              <th class="px-4 py-2.5"></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-flixer-border/40">
            <tr v-for="d in devices" :key="d.id" class="transition hover:bg-white/[0.02]">
              <td class="px-4 py-2.5 font-semibold text-flixer-text">{{ d.device }}</td>
              <td class="px-3 py-2.5 text-flixer-muted">{{ d.app }}</td>
              <td class="px-3 py-2.5 text-flixer-muted">{{ d.user.username }}</td>
              <td class="px-3 py-2.5 font-mono text-[11px] text-flixer-muted">{{ d.ipAddress ?? '—' }}</td>
              <td class="px-3 py-2.5 text-flixer-muted">{{ relativeTime(d.lastSeenAt) }}</td>
              <td class="px-4 py-2.5 text-right">
                <StatusPill v-if="d.current" tone="accent">{{ t('admin.devices.thisDevice') }}</StatusPill>
                <UiButton v-else variant="danger" size="xs" :disabled="signingOutId === d.id" @click="signOut(d)">
                  {{ t('admin.devices.signOut') }}
                </UiButton>
              </td>
            </tr>
            <tr v-if="devices.length === 0 && !devicesError">
              <td colspan="6" class="py-8 text-center text-flixer-muted">{{ t('admin.devices.emptyDevices') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </AdminSection>

    <AdminSection v-if="part !== 'devices'" :title="t('admin.devices.apiKeysTitle')" :description="t('admin.devices.apiKeysDescription')" icon="lucide:key-round">
      <template #actions>
        <StatusPill tone="accent">{{ apiKeys.length }}</StatusPill>
        <UiButton variant="primary" size="xs" @click="openCreateKey">
          {{ t('admin.devices.newApiKey') }}
        </UiButton>
      </template>

      <p v-if="keysError" role="alert" class="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ keysError }}</p>
      <ul v-if="apiKeys.length" class="grid gap-2.5">
        <li v-for="k in apiKeys" :key="k.id" class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4 py-3.5 transition hover:border-flixer-border">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <p class="text-sm font-semibold text-flixer-text">{{ k.name }}</p>
              <code class="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[11px] text-flixer-muted">{{ k.prefix }}…</code>
              <StatusPill :tone="isFullAccess(k) ? 'warn' : 'accent'">
                {{ isFullAccess(k) ? t('admin.devices.fullAccess') : t('admin.devices.scopesCount', { count: k.scopes.length }) }}
              </StatusPill>
              <StatusPill v-if="k.expiresAt" :tone="isExpired(k) ? 'bad' : 'neutral'">
                {{ isExpired(k) ? t('admin.devices.expired') : t('admin.devices.expiresOn', { date: formatDate(k.expiresAt) }) }}
              </StatusPill>
            </div>
            <div v-if="!isFullAccess(k)" class="mt-1.5 flex flex-wrap gap-1">
              <code v-for="scope in k.scopes.slice(0, 5)" :key="scope" class="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-flixer-muted">{{ scope }}</code>
              <span v-if="k.scopes.length > 5" class="px-1 text-[10px] text-flixer-muted">+{{ k.scopes.length - 5 }}</span>
            </div>
            <p class="mt-1 text-xs text-flixer-muted">
              {{ t('admin.devices.createdBy', { name: k.owner.displayName }) }} · {{ t('admin.devices.created') }} {{ formatDate(k.createdAt) }} · {{ t('admin.devices.used') }} {{ relativeTime(k.lastUsedAt) }}
            </p>
          </div>
          <div class="flex shrink-0 items-center gap-1.5">
            <UiButton variant="secondary" size="xs" @click="openEditKey(k)">
              {{ t('admin.devices.editScopes') }}
            </UiButton>
            <UiButton variant="danger" size="xs" :disabled="revokingId === k.id" @click="revoke(k)">
              {{ t('admin.devices.revoke') }}
            </UiButton>
          </div>
        </li>
      </ul>
      <p v-else-if="!keysError" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('admin.devices.emptyKeys') }}</p>
    </AdminSection>
  </div>
</template>
