<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { deleteOidcClient, getOidcConfiguration, listOidcClients, type OidcClient } from '../../api/oidc'
import { confirmAction } from '../../composables/confirm'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import AdminSection from './AdminSection.vue'
import CreateOidcClientModal from './CreateOidcClientModal.vue'
import OidcClientScopesModal from './OidcClientScopesModal.vue'
import OidcConfigModal from './OidcConfigModal.vue'
import StatusPill from './StatusPill.vue'

const { t } = useI18n()
const clients = ref<OidcClient[]>([])
const issuer = ref('')
const publicUrl = ref('')
const configuredUrl = ref('')
const configurationLoaded = ref(false)
const error = ref('')
const resourceScopes = [
  'subscriptions:read',
  'entitlements:read',
  'purchases:read',
  'access:check',
  'library:read',
  'favorites:read',
  'playlists:read',
  'progress:read',
  'history:read',
  'preferences:read',
] as const

async function load(loadConfiguration = false) {
  const [clientsError, list] = await catchError(listOidcClients())
  if (clientsError) error.value = describeRequestError(clientsError, t('oidc.admin.loadError'))
  else {
    clients.value = list
    error.value = ''
  }
  if (!loadConfiguration) return
  const [configError, config] = await catchError(getOidcConfiguration())
  if (configError) {
    error.value = describeRequestError(configError, t('oidc.admin.loadError'))
  } else {
    issuer.value = config.issuer
    configuredUrl.value = config.publicUrl
    publicUrl.value = config.publicUrl || window.location.origin
    configurationLoaded.value = true
  }
}

async function openConfig() {
  const updated = await openModal<{ publicUrl: string; issuer: string }>(OidcConfigModal, {
    props: { publicUrl: publicUrl.value, configuredUrl: configuredUrl.value },
  }).catch(() => null)
  if (updated) {
    publicUrl.value = updated.publicUrl
    configuredUrl.value = updated.publicUrl
    issuer.value = updated.issuer
  }
}

async function openCreate() {
  const created = await openModal<boolean>(CreateOidcClientModal).catch(() => false)
  if (created) await load()
}

async function openScopes(client: OidcClient) {
  const nextScopes = await openModal<string[]>(OidcClientScopesModal, {
    props: { client, resourceScopes },
  }).catch(() => null)
  if (nextScopes) client.resourceScopes = nextScopes
}

async function remove(client: OidcClient) {
  if (!(await confirmAction(t('oidc.admin.confirmDelete', { name: client.name }), { danger: true }))) return
  const [failure] = await catchError(deleteOidcClient(client.id))
  if (failure) notify.error(describeRequestError(failure, t('oidc.admin.deleteError')))
  else await load()
}

onMounted(() => void load(true))
</script>

<template>
  <AdminSection :title="t('oidc.admin.title')" :description="t('oidc.admin.description')" icon="lucide:shield-check">
    <template #actions>
      <UiButton type="button" variant="secondary" size="xs" :disabled="!configurationLoaded" @click="openConfig">
        {{ t('oidc.admin.configureProvider') }}
      </UiButton>
      <UiButton type="button" variant="primary" size="xs" :disabled="!issuer" @click="openCreate">
        {{ t('oidc.admin.newClient') }}
      </UiButton>
    </template>

    <p v-if="error" class="mb-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200" role="alert">{{ error }}</p>

    <div class="mb-5 grid gap-3 sm:grid-cols-2">
      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
        <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('oidc.admin.publicUrl') }}</p>
        <p class="mt-1 truncate font-mono text-xs text-flixer-text">{{ publicUrl || '—' }}</p>
      </div>
      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
        <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('oidc.admin.issuer') }}</p>
        <p class="mt-1 truncate font-mono text-xs text-flixer-text">{{ issuer || '—' }}</p>
      </div>
    </div>

    <ul v-if="clients.length" class="grid gap-3">
      <li v-for="client in clients" :key="client.id" class="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 transition hover:border-flixer-border">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <p class="text-sm font-semibold text-flixer-text">{{ client.name }}</p>
            <StatusPill tone="accent">{{ t('oidc.admin.scopesCount', { count: client.resourceScopes.length, total: resourceScopes.length }) }}</StatusPill>
          </div>
          <p class="mt-1 break-all font-mono text-[11px] text-flixer-muted">{{ client.id }}</p>
          <div v-if="client.redirectUris.length" class="mt-2 flex flex-wrap gap-1.5">
            <code v-for="uri in client.redirectUris" :key="uri" class="rounded bg-white/5 px-2 py-0.5 font-mono text-[11px] text-flixer-muted">{{ uri }}</code>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <UiButton type="button" variant="secondary" size="xs" @click="openScopes(client)">
            {{ t('oidc.admin.manageScopes') }}
          </UiButton>
          <UiButton type="button" variant="danger" size="xs" @click="remove(client)">
            {{ t('oidc.admin.delete') }}
          </UiButton>
        </div>
      </li>
    </ul>
    <p v-else class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">
      {{ t('oidc.admin.noClients') }}
    </p>
  </AdminSection>
</template>
