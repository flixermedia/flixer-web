<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import UiButton from '../ui/UiButton.vue'
import AdminSkeleton from './AdminSkeleton.vue'
import { deleteNetworkShare, getNetworkShareSupport, listNetworkShares, reconnectNetworkShare, type NetworkShare, type NetworkShareProtocol } from '../../api'
import { confirmAction } from '../../composables/confirm'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { useLiveTopic } from '../../composables/useLive'
import AdminSection from './AdminSection.vue'
import NetworkShareModal from './NetworkShareModal.vue'
import StatusPill from './StatusPill.vue'
import { catchError } from '../../utils/catchError'

const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()

const shares = ref<NetworkShare[]>([])
const loading = ref(true)
const error = ref('')
const busyId = ref<string | null>(null)
const supportedProtocols = ref<NetworkShareProtocol[]>(['smb', 'nfs', 'webdav', 's3'])
const supported = computed(() => supportedProtocols.value.length > 0)

const TONES = { connected: 'good', connecting: 'warn', error: 'bad' } as const
const PROTOCOL_ICONS = { smb: 'lucide:server', nfs: 'lucide:hard-drive', webdav: 'lucide:globe', s3: 'lucide:database' } as const

async function load() {
  try {
    const [requestError, result] = await catchError(listNetworkShares())
    if (requestError) {
      error.value = describeRequestError(requestError, t('admin.networkShares.loadError'))
    } else {
      shares.value = result
      error.value = ''
    }
  } finally {
    loading.value = false
  }
}

async function openForm(share: NetworkShare | null) {
  const saved = await openModal<boolean>(NetworkShareModal, {
    props: {
      share: share ?? undefined,
      supportedProtocols: supportedProtocols.value,
    },
  }).catch(() => false)
  if (!saved) return
  await load()
  emit('changed')
}

async function reconnect(share: NetworkShare) {
  busyId.value = share.id
  try {
    const [requestError, result] = await catchError(reconnectNetworkShare(share.id))
    if (requestError) {
      notify.error(describeRequestError(requestError, t('admin.networkShares.reconnectError')))
    } else if (result.status === 'connected') notify.success(t('admin.networkShares.reconnected'))
    else notify.error(result.error || t('admin.networkShares.reconnectError'))
  } finally {
    busyId.value = null
    await load()
    emit('changed')
  }
}

async function remove(share: NetworkShare) {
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
    await load()
    emit('changed')
  }
}

onMounted(() => {
  void load()
  getNetworkShareSupport()
    .then((result) => {
      if (Array.isArray(result.protocols)) {
        supportedProtocols.value = result.protocols
      } else {
        supportedProtocols.value = result.supported ? ['smb', 'nfs', 'webdav', 's3'] : ['nfs', 'webdav', 's3']
      }
    })
    .catch(() => undefined)
})

const live = useLiveTopic<NetworkShare[]>('shares')
watch(live.data, (value) => {
  if (value) shares.value = value
})
</script>

<template>
  <AdminSection v-if="supported || shares.length > 0" :title="t('admin.networkShares.title')" :description="t('admin.networkShares.description')" icon="lucide:hard-drive">
    <template #actions>
      <UiButton v-if="supported" type="button" variant="primary" size="xs" @click="openForm(null)">
        <Icon icon="lucide:plus" class="size-3.5" aria-hidden="true" />
        <span>{{ t('admin.networkShares.add') }}</span>
      </UiButton>
    </template>

    <p v-if="error" role="alert" class="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ error }}</p>

    <AdminSkeleton v-if="loading && shares.length === 0" variant="cards" />
    <ul v-else class="flex flex-col gap-3">
      <li
        v-for="share in shares"
        :key="share.id"
        class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 transition hover:border-flixer-accent/40"
      >
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex min-w-0 items-center gap-3">
            <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-flixer-primary/15 text-flixer-accent ring-1 ring-flixer-accent/20">
              <Icon :icon="PROTOCOL_ICONS[share.protocol]" class="size-4" aria-hidden="true" />
            </span>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <p class="truncate text-sm font-semibold text-flixer-text">{{ share.name }}</p>
                <StatusPill :tone="TONES[share.status]">{{ t(`admin.networkShares.status.${share.status}`) }}</StatusPill>
              </div>
              <p class="mt-0.5 truncate font-mono text-xs text-flixer-muted">{{ share.protocol.toUpperCase() }} · {{ share.host }} / {{ share.share }}</p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <UiButton type="button" variant="secondary" size="xs" :disabled="busyId === share.id" @click="reconnect(share)">{{ t('admin.networkShares.reconnect') }}</UiButton>
            <UiButton type="button" variant="secondary" size="xs" :disabled="busyId === share.id" @click="openForm(share)">{{ t('admin.networkShares.manage') }}</UiButton>
            <UiButton type="button" variant="danger" size="xs" :disabled="busyId === share.id" @click="remove(share)">{{ t('admin.networkShares.delete') }}</UiButton>
          </div>
        </div>
        <p v-if="share.status === 'error' && share.error" class="mt-2.5 rounded-lg border border-red-400/20 bg-red-500/10 px-3 py-1.5 text-xs text-red-200">{{ share.error }}</p>
      </li>
      <li v-if="!loading && shares.length === 0 && !error" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('admin.networkShares.empty') }}</li>
    </ul>
  </AdminSection>
</template>
