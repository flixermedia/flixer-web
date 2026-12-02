<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { Button } from '@ui-sdk/vue/button'
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  deleteNetworkShare,
  getNetworkShareSupport,
  listNetworkShares,
  reconnectNetworkShare,
  type NetworkShare,
  type NetworkShareProtocol,
} from '../../api'
import NetworkShareModal from '../../components/admin/NetworkShareModal.vue'
import StatusPill from '../../components/admin/StatusPill.vue'
import { confirmAction } from '../../composables/confirm'
import { useLiveTopic } from '../../composables/useLive'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import SetupNotice from '../SetupNotice.vue'
import StepFrame from '../StepFrame.vue'
import { WIZARD_KEY } from '../stepContract'

const { t } = useI18n()
const wizard = inject(WIZARD_KEY)!

const shares = ref<NetworkShare[]>([])
const loading = ref(true)
const error = ref('')
const busyId = ref<string | null>(null)
const supportedProtocols = ref<NetworkShareProtocol[]>(['smb', 'nfs', 'webdav', 's3'])
const smbSupported = ref(true)

const TONES = { connected: 'good', connecting: 'warn', error: 'bad' } as const

interface ProtocolOption {
  id: NetworkShareProtocol
  icon: string
  titleKey: string
  descriptionKey: string
}

const ALL_PROTOCOL_OPTIONS: ProtocolOption[] = [
  { id: 'smb', icon: 'lucide:server', titleKey: 'setup.storage.protocols.smb.title', descriptionKey: 'setup.storage.protocols.smb.description' },
  { id: 'nfs', icon: 'lucide:hard-drive', titleKey: 'setup.storage.protocols.nfs.title', descriptionKey: 'setup.storage.protocols.nfs.description' },
  { id: 'webdav', icon: 'lucide:globe', titleKey: 'setup.storage.protocols.webdav.title', descriptionKey: 'setup.storage.protocols.webdav.description' },
  { id: 's3', icon: 'lucide:database', titleKey: 'setup.storage.protocols.s3.title', descriptionKey: 'setup.storage.protocols.s3.description' },
]

const protocolOptions = computed(() =>
  ALL_PROTOCOL_OPTIONS.filter((option) => supportedProtocols.value.includes(option.id)),
)

async function loadShares(): Promise<void> {
  const [requestError, result] = await catchError(listNetworkShares())
  if (requestError) {
    error.value = describeRequestError(requestError, t('admin.networkShares.loadError'))
  } else {
    shares.value = result
    error.value = ''
  }
}

onMounted(async () => {
  try {
    const [, support] = await Promise.all([
      loadShares(),
      getNetworkShareSupport().catch(() => ({ supported: true, smb: true, protocols: ['smb', 'nfs', 'webdav', 's3'] as NetworkShareProtocol[] })),
    ])
    smbSupported.value = support.smb ?? support.supported
    if (Array.isArray(support.protocols)) {
      supportedProtocols.value = support.protocols
    } else {
      supportedProtocols.value = support.supported ? ['smb', 'nfs', 'webdav', 's3'] : ['nfs', 'webdav', 's3']
    }
  } finally {
    loading.value = false
  }
})

const live = useLiveTopic<NetworkShare[]>('shares')
watch(live.data, (value) => {
  if (value) shares.value = value
})

async function openShareModal(share: NetworkShare | null, initialProtocol?: NetworkShareProtocol): Promise<void> {
  const saved = await openModal<boolean>(NetworkShareModal, {
    props: {
      share: share ?? undefined,
      supportedProtocols: supportedProtocols.value,
      initialProtocol,
    },
  }).catch(() => false)
  if (!saved) return
  await loadShares()
}

async function reconnect(share: NetworkShare): Promise<void> {
  busyId.value = share.id
  try {
    const [requestError, result] = await catchError(reconnectNetworkShare(share.id))
    if (requestError) {
      notify.error(describeRequestError(requestError, t('admin.networkShares.reconnectError')))
    } else if (result.status === 'connected') {
      notify.success(t('admin.networkShares.reconnected'))
    } else {
      notify.error(result.error || t('admin.networkShares.reconnectError'))
    }
  } finally {
    busyId.value = null
    await loadShares()
  }
}

async function remove(share: NetworkShare): Promise<void> {
  if (!(await confirmAction(t('admin.networkShares.confirmDelete', { name: share.name }), { danger: true }))) return
  busyId.value = share.id
  try {
    const [requestError] = await catchError(deleteNetworkShare(share.id))
    if (requestError) {
      notify.error(describeRequestError(requestError, t('admin.networkShares.deleteError')))
    } else {
      notify.success(t('admin.networkShares.deleted'))
    }
  } finally {
    busyId.value = null
    await loadShares()
  }
}

async function submit(): Promise<boolean> {
  wizard.progress.value.completedSteps = [...new Set([...wizard.progress.value.completedSteps, 'storage'])]
  return true
}

defineExpose({ submit })
</script>

<template>
  <StepFrame :title="t('setup.storage.title')" :description="t('setup.storage.description')" optional>
    <SetupNotice v-if="!loading && !smbSupported && protocolOptions.length > 0" kind="info">
      {{ t('setup.storage.smbUnavailableNotice') }}
    </SetupNotice>
    <SetupNotice v-else-if="!loading && protocolOptions.length === 0" kind="info">
      {{ t('setup.storage.noneSupportedNotice') }}
    </SetupNotice>

    <!-- Supported Network Storage Protocols -->
    <div v-if="protocolOptions.length > 0" class="grid gap-2.5 sm:grid-cols-2">
      <button
        v-for="option in protocolOptions"
        :key="option.id"
        type="button"
        class="flex items-start justify-between gap-3 rounded-lg border border-flixer-border/80 bg-flixer-surface/50 p-4 text-left transition hover:border-flixer-accent/50 hover:bg-flixer-surface/80"
        @click="void openShareModal(null, option.id)"
      >
        <div class="flex items-start gap-3">
          <span class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-flixer-primary/15 text-flixer-accent">
            <Icon :icon="option.icon" class="size-4" aria-hidden="true" />
          </span>
          <div>
            <p class="text-sm font-semibold text-flixer-text">{{ t(option.titleKey) }}</p>
            <p class="mt-0.5 text-xs leading-5 text-flixer-muted">{{ t(option.descriptionKey) }}</p>
          </div>
        </div>
        <span class="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md border border-flixer-border bg-flixer-background/70 px-2 py-1 text-[11px] font-semibold text-flixer-accent">
          <Icon icon="lucide:plus" class="size-3" aria-hidden="true" />
          {{ t('setup.storage.addShort') }}
        </span>
      </button>
    </div>

    <!-- Configured Network Shares -->
    <div v-if="shares.length > 0" class="flex flex-col gap-2">
      <p class="text-xs font-semibold uppercase tracking-wider text-flixer-muted">
        {{ t('setup.storage.configured') }}
      </p>
      <div
        v-for="share in shares"
        :key="share.id"
        class="flex flex-col gap-2 rounded-xl border border-flixer-border/80 bg-flixer-surface/60 px-4 py-3"
      >
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <p class="truncate text-sm font-semibold text-flixer-text">{{ share.name }}</p>
              <StatusPill :tone="TONES[share.status]">{{ t(`admin.networkShares.status.${share.status}`) }}</StatusPill>
            </div>
            <p class="mt-0.5 truncate font-mono text-xs text-flixer-muted">
              {{ share.protocol.toUpperCase() }} · {{ share.host }} / {{ share.share }}
            </p>
          </div>
          <div class="flex items-center gap-1.5">
            <Button
              type="button"
              class="h-8 rounded-lg border border-flixer-border bg-transparent px-2.5 text-xs font-medium text-flixer-text hover:bg-white/5 disabled:opacity-50"
              :disabled="busyId === share.id"
              @click="void reconnect(share)"
            >
              {{ t('admin.networkShares.reconnect') }}
            </Button>
            <Button
              type="button"
              class="h-8 rounded-lg border border-flixer-border bg-transparent px-2.5 text-xs font-medium text-flixer-text hover:bg-white/5 disabled:opacity-50"
              :disabled="busyId === share.id"
              @click="void openShareModal(share)"
            >
              {{ t('admin.networkShares.manage') }}
            </Button>
            <Button
              type="button"
              class="h-8 rounded-lg border border-flixer-border bg-transparent px-2.5 text-xs text-flixer-muted hover:text-rose-400 disabled:opacity-50"
              :aria-label="t('admin.networkShares.delete')"
              :disabled="busyId === share.id"
              @click="void remove(share)"
            >
              <Icon icon="lucide:trash-2" class="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <p v-if="share.status === 'error' && share.error" class="text-xs text-red-300">{{ share.error }}</p>
      </div>
    </div>

    <SetupNotice v-if="error" kind="error">{{ error }}</SetupNotice>
  </StepFrame>
</template>
