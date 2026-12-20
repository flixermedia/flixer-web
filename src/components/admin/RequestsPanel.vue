<script setup lang="ts">
import { Input } from '@ui-sdk/vue/input'
import { openModal } from '@kolirt/vue-modal'
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { api, deleteRequestService, getRequestWebhookCredentials, getRequestsConfig, listMediaLibraries, listRequestServices, listRequestUsers, listSettings, saveRequestService, updateRequestUser, type MediaLibrary, type RequestServiceView, type RequestUserView, type RequestWebhookCredentials } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { useWindowedList } from '../../composables/useWindowedList'
import { catchError } from '../../utils/catchError'
import ConfirmModal from '../ui/ConfirmModal.vue'
import InfiniteScrollSentinel from '../ui/InfiniteScrollSentinel.vue'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'
import AdminSection from './AdminSection.vue'
import RequestServiceModal from './RequestServiceModal.vue'
import RequestSettingsModal from './RequestSettingsModal.vue'
import ServiceWebhookModal from './ServiceWebhookModal.vue'
import StatusPill from './StatusPill.vue'

const { t } = useI18n()
const config = ref<Awaited<ReturnType<typeof getRequestsConfig>> | null>(null)
const settings = ref<Record<string, unknown>>({})
const services = ref<RequestServiceView[]>([])
const libraries = ref<MediaLibrary[]>([])
const users = ref<RequestUserView[]>([])
const userQuery = ref('')
const filteredUsers = computed(() => {
  const needle = userQuery.value.trim().toLowerCase()
  if (!needle) return users.value
  return users.value.filter((u) => `${u.displayName ?? ''} ${u.username}`.toLowerCase().includes(needle))
})
const { visibleItems: visibleUsers, hasMore: hasMoreUsers, setSentinel: setUsersSentinel } = useWindowedList(filteredUsers, 30)
const webhookCredentials = ref<RequestWebhookCredentials | null>(null)
const overrides: Record<string, RequestUserView> = reactive({})

const enabledTypesLabel = computed(() => {
  const parts: string[] = []
  if (settings.value.requests_movies_enabled !== false) parts.push('Movies')
  if (settings.value.requests_tv_enabled !== false) parts.push('TV')
  if (settings.value.requests_music_enabled !== false) parts.push('Music')
  if (settings.value.requests_books_enabled !== false) parts.push('Books')
  if (settings.value.requests_audiobooks_enabled !== false) parts.push('Audiobooks')
  return parts.length ? parts.join(' · ') : 'None'
})

const quotaSummary = computed(() => {
  const limit = Number(settings.value.requests_quota_limit ?? 0)
  const days = Number(settings.value.requests_quota_days ?? 7)
  return limit > 0 ? `${limit} / ${days}d` : t('admin.requests.unlimitedQuota')
})

async function load() {
  const section = <T,>(request: Promise<T>, apply: (value: T) => void) =>
    catchError(request).then(([error, value]) => {
      if (error) return error
      apply(value as T)
      return null
    })
  const errors = await Promise.all([
    section(listSettings(), (list) => {
      settings.value = Object.fromEntries(list.map(({ key, value }) => [key, value]))
    }),
    section(listRequestServices(), (list) => {
      services.value = list
    }),
    section(listRequestUsers(), (list) => {
      users.value = list
      for (const user of list) overrides[user.id] = { ...user }
    }),
    section(getRequestsConfig(), (value) => {
      config.value = value
    }),
    section(listMediaLibraries(), (list) => {
      libraries.value = list
    }),
    section(getRequestWebhookCredentials(), (value) => {
      webhookCredentials.value = value
    }),
  ])
  const failure = errors.find((error) => error !== null)
  if (failure) notify.error(describeRequestError(failure, t('admin.requests.loadError')))
}

function webhookUrl(service: RequestServiceView) {
  const base = new URL(api.defaults.baseURL || '/api', window.location.origin)
  base.pathname = `${base.pathname.replace(/\/+$/, '')}/requests/webhook/${service.kind}/${service.id}`
  return base.toString()
}

async function openPolicySettings() {
  const next = await openModal<Record<string, unknown>>(RequestSettingsModal, { props: { settings: settings.value } }).catch(() => null)
  if (next) settings.value = next
}

async function openWebhook(service: RequestServiceView) {
  if (!webhookCredentials.value) return
  const next = await openModal<RequestWebhookCredentials>(ServiceWebhookModal, {
    props: { service, webhookUrl: webhookUrl(service), credentials: webhookCredentials.value },
  }).catch(() => null)
  if (next) webhookCredentials.value = next
}

async function openEditor(service?: RequestServiceView) {
  const saved = await openModal<boolean>(RequestServiceModal, { props: { service, libraries: libraries.value } }).catch(() => false)
  if (saved) await load()
}

async function toggleServiceEnabled(service: RequestServiceView) {
  const { id, hasKey: _hasKey, libraryName: _libraryName, ...rest } = service
  const [error] = await catchError(saveRequestService({ ...rest, libraryId: service.libraryId ?? undefined, enabled: !service.enabled }, id))
  if (error) notify.error(describeRequestError(error))
  else await load()
}

async function removeService(id: string) {
  const confirmed = await openModal<boolean>(ConfirmModal, { props: { message: t('admin.requests.confirmDeleteService'), confirmLabel: t('admin.requests.removeService'), danger: true } }).catch(() => false)
  if (!confirmed) return
  const [error] = await catchError(deleteRequestService(id))
  if (error) notify.error(describeRequestError(error))
  else await load()
}

function setUserNumber(id: string, field: 'quotaLimit' | 'quotaDays', value: string) {
  overrides[id][field] = value === '' ? null : Number(value)
}

async function saveUser(id: string) {
  const [error] = await catchError(
    updateRequestUser(id, {
      canRequest: overrides[id].canRequest,
      autoApprove: overrides[id].autoApprove,
      quotaLimit: overrides[id].quotaLimit,
      quotaDays: overrides[id].quotaDays,
    }),
  )
  if (error) notify.error(describeRequestError(error))
  else notify.success(t('admin.requests.saved'))
}

onMounted(load)
</script>

<template>
  <div class="flex flex-col gap-6">
    <AdminSection :title="t('admin.requests.generalTitle')" :description="t('admin.requests.generalDescription')" icon="lucide:inbox">
      <template #actions>
        <StatusPill :tone="settings.requests_enabled ? 'good' : 'neutral'">
          {{ settings.requests_enabled ? t('common.enabled') : t('common.disabled') }}
        </StatusPill>
        <UiButton type="button" variant="primary" size="xs" @click="openPolicySettings">
          {{ t('admin.requests.configurePolicy') }}
        </UiButton>
      </template>

      <div v-if="config && (!config.tmdbConfigured || !config.discogsConfigured)" class="mb-4 space-y-2">
        <p v-if="!config.tmdbConfigured" class="rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-3.5 py-2.5 text-xs leading-5 text-amber-200">{{ t('admin.requests.tmdbWarning') }}</p>
        <p v-if="!config.discogsConfigured" class="rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-3.5 py-2.5 text-xs leading-5 text-amber-200">{{ t('admin.requests.discogsWarning') }}</p>
      </div>

      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.requests.enabled') }}</p>
          <p class="mt-1.5"><StatusPill :tone="settings.requests_enabled ? 'good' : 'neutral'">{{ settings.requests_enabled ? t('common.enabled') : t('common.disabled') }}</StatusPill></p>
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.requests.mediaTypesLabel') }}</p>
          <p class="mt-1.5 text-sm font-semibold text-flixer-text">{{ enabledTypesLabel }}</p>
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.requests.autoApprove') }}</p>
          <p class="mt-1.5"><StatusPill :tone="settings.requests_auto_approve ? 'accent' : 'neutral'">{{ settings.requests_auto_approve ? t('common.enabled') : t('common.disabled') }}</StatusPill></p>
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.requests.defaultQuotaLabel') }}</p>
          <p class="mt-1.5 font-mono text-sm font-semibold text-flixer-text">{{ quotaSummary }}</p>
        </div>
      </div>
    </AdminSection>

    <AdminSection :title="t('admin.requests.servicesTitle')" :description="t('admin.requests.servicesDescription')" icon="lucide:server-cog">
      <template #actions>
        <StatusPill tone="accent">{{ services.length }}</StatusPill>
        <UiButton type="button" variant="primary" size="xs" @click="openEditor()">{{ t('admin.requests.addService') }}</UiButton>
      </template>

      <ul v-if="services.length" class="grid gap-3 md:grid-cols-2">
        <li v-for="service in services" :key="service.id" class="flex flex-col justify-between rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 transition hover:border-flixer-border">
          <div class="flex items-start gap-3">
            <span class="grid size-10 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.06] text-sm font-bold text-flixer-accent" :aria-label="service.kind">{{ service.kind === 'sonarr' ? 'S' : service.kind === 'radarr' ? 'R' : service.kind === 'fetcher' ? 'F' : 'L' }}</span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <h3 class="truncate text-sm font-semibold text-white">{{ service.name }}</h3>
                <StatusPill tone="neutral">{{ service.kind }}</StatusPill>
                <StatusPill v-if="service.isDefault" tone="accent">{{ t('admin.requests.defaultService') }}</StatusPill>
                <StatusPill :tone="service.enabled ? 'good' : 'neutral'">{{ service.enabled ? t('admin.requests.serviceEnabled') : t('admin.requests.serviceDisabled') }}</StatusPill>
              </div>
              <p class="mt-1 truncate font-mono text-xs text-flixer-muted">{{ service.url }}</p>
              <div class="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-flixer-muted">
                <span v-if="service.libraryId" class="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5">{{ t('admin.requests.library') }}: {{ service.libraryName || libraries.find((library) => library.id === service.libraryId)?.name }}</span>
                <span v-else-if="service.kind === 'fetcher'" class="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5">{{ t('admin.requests.allWritableLibraries') }}</span>
                <span v-else class="rounded-full border border-amber-300/25 bg-amber-300/10 px-2 py-0.5 font-semibold text-amber-100">{{ t('admin.requests.notLinkedLibrary') }}</span>
                <span v-if="service.rootFolder" class="truncate font-mono">{{ service.rootFolder }}</span>
              </div>
            </div>
          </div>
          <div class="mt-4 flex flex-wrap justify-end gap-1.5 border-t border-flixer-border/50 pt-3">
            <UiButton v-if="webhookCredentials && service.kind !== 'fetcher' && service.enabled && service.libraryId" type="button" variant="secondary" size="xs" @click="openWebhook(service)">{{ t('admin.requests.webhookButton') }}</UiButton>
            <UiButton type="button" variant="secondary" size="xs" @click="toggleServiceEnabled(service)">{{ service.enabled ? t('admin.requests.disableService') : t('admin.requests.enableService') }}</UiButton>
            <UiButton type="button" variant="secondary" size="xs" @click="openEditor(service)">{{ t('admin.requests.editService') }}</UiButton>
            <UiButton v-if="service.kind !== 'fetcher'" type="button" variant="danger" size="xs" @click="removeService(service.id)">{{ t('admin.requests.removeService') }}</UiButton>
          </div>
        </li>
      </ul>
      <p v-else class="rounded-xl border border-dashed border-flixer-border/70 px-4 py-8 text-center text-xs text-flixer-muted">{{ t('admin.requests.noServices') }}</p>
    </AdminSection>

    <AdminSection :title="t('admin.requests.usersTitle')" :description="t('admin.requests.usersDescription')" icon="lucide:users">
      <template #actions>
        <Input v-if="users.length" v-model="userQuery" type="search" :placeholder="t('admin.requests.searchUsersPlaceholder')" class="h-9 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-xs text-flixer-text placeholder:text-flixer-muted/70 outline-none focus:border-flixer-accent/60" />
      </template>

      <div v-if="users.length" class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
        <table class="w-full min-w-[46rem] border-collapse text-left text-xs">
          <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
            <tr>
              <th scope="col" class="px-4 py-2.5 font-semibold">{{ t('admin.requests.user') }}</th>
              <th scope="col" class="px-3 py-2.5 font-semibold">{{ t('admin.requests.canRequest') }}</th>
              <th scope="col" class="px-3 py-2.5 font-semibold">{{ t('admin.requests.autoApprove') }}</th>
              <th scope="col" class="px-3 py-2.5 font-semibold">{{ t('admin.requests.quotaLimit') }}</th>
              <th scope="col" class="px-3 py-2.5 font-semibold">{{ t('admin.requests.quotaDays') }}</th>
              <th scope="col" class="px-4 py-2.5"><span class="sr-only">{{ t('common.save') }}</span></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-flixer-border/40">
            <tr v-for="user in visibleUsers" :key="user.id" class="transition hover:bg-white/[0.02]">
              <th scope="row" class="px-4 py-2.5 font-medium text-white">
                <span class="block max-w-44 truncate font-semibold">{{ user.displayName || user.username }}</span>
                <span class="mt-0.5 block text-[11px] font-normal text-flixer-muted">{{ user.username }}</span>
              </th>
              <td class="px-3 py-2">
                <UiSelect
                  :model-value="overrides[user.id].canRequest === null ? 'null' : String(overrides[user.id].canRequest)"
                  :aria-label="`${t('admin.requests.canRequest')}: ${user.username}`"
                  :options="[
                    { value: 'null', label: t('admin.requests.inherit') },
                    { value: 'true', label: t('admin.requests.allow') },
                    { value: 'false', label: t('admin.requests.deny') },
                  ]"
                  @update:model-value="(v) => { overrides[user.id].canRequest = v === 'null' ? null : v === 'true' }"
                />
              </td>
              <td class="px-3 py-2">
                <UiSelect
                  :model-value="overrides[user.id].autoApprove === null ? 'null' : String(overrides[user.id].autoApprove)"
                  :aria-label="`${t('admin.requests.autoApprove')}: ${user.username}`"
                  :options="[
                    { value: 'null', label: t('admin.requests.inherit') },
                    { value: 'true', label: t('admin.requests.allow') },
                    { value: 'false', label: t('admin.requests.deny') },
                  ]"
                  @update:model-value="(v) => { overrides[user.id].autoApprove = v === 'null' ? null : v === 'true' }"
                />
              </td>
              <td class="px-3 py-2">
                <Input :model-value="overrides[user.id].quotaLimit === null ? '' : String(overrides[user.id].quotaLimit)" :aria-label="`${t('admin.requests.quotaLimit')}: ${user.username}`" type="number" min="0" class="h-9 w-24 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-2.5 font-mono text-xs text-flixer-text outline-none focus:border-flixer-accent/60" @update:model-value="setUserNumber(user.id, 'quotaLimit', String($event))" />
              </td>
              <td class="px-3 py-2">
                <Input :model-value="overrides[user.id].quotaDays === null ? '' : String(overrides[user.id].quotaDays)" :aria-label="`${t('admin.requests.quotaDays')}: ${user.username}`" type="number" min="1" max="365" class="h-9 w-24 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-2.5 font-mono text-xs text-flixer-text outline-none focus:border-flixer-accent/60" @update:model-value="setUserNumber(user.id, 'quotaDays', String($event))" />
              </td>
              <td class="px-4 py-2 text-right">
                <UiButton type="button" variant="secondary" size="xs" :aria-label="`${t('common.save')}: ${user.username}`" @click="saveUser(user.id)">{{ t('common.save') }}</UiButton>
              </td>
            </tr>
          </tbody>
        </table>
        <InfiniteScrollSentinel :has-more="hasMoreUsers" :set-sentinel="setUsersSentinel" />
      </div>
      <p v-else class="rounded-xl border border-dashed border-flixer-border/70 px-4 py-8 text-center text-xs text-flixer-muted">{{ t('admin.requests.noUsers') }}</p>
    </AdminSection>
  </div>
</template>
