<script setup lang="ts">
import { Input } from '@ui-sdk/vue/input'
import { openModal } from '@kolirt/vue-modal'
import { onMounted, reactive, ref } from 'vue'
import InfiniteScrollSentinel from '../ui/InfiniteScrollSentinel.vue'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'
import { useI18n } from 'vue-i18n'
import { api, deleteRequestService, getRequestWebhookCredentials, getRequestsConfig, listMediaLibraries, listRequestServices, listRequestUsers, listSettings, rotateRequestWebhookCredentials, updateRequestUser, updateSetting, type MediaLibrary, type RequestServiceView, type RequestUserView, type RequestWebhookCredentials, type SettingRequestValue } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { useWindowedList } from '../../composables/useWindowedList'
import { catchError } from '../../utils/catchError'
import { copyToClipboard } from '../../utils/clipboard'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'
import ConfirmModal from '../ui/ConfirmModal.vue'
import RequestServiceModal from './RequestServiceModal.vue'

const { t } = useI18n()
const config = ref<Awaited<ReturnType<typeof getRequestsConfig>> | null>(null)
const settings = ref<Record<string, unknown>>({})
const quotaLimit = ref('0')
const quotaDays = ref('7')
const services = ref<RequestServiceView[]>([])
const libraries = ref<MediaLibrary[]>([])
const users = ref<RequestUserView[]>([])
const { visibleItems: visibleUsers, hasMore: hasMoreUsers, setSentinel: setUsersSentinel } = useWindowedList(users, 30)
const webhookCredentials = ref<RequestWebhookCredentials | null>(null)
const overrides: Record<string, RequestUserView> = reactive({})
const inputClass = 'mt-1 w-full h-11 rounded border border-flixer-border bg-flixer-surface/50 px-3.5 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60'
async function load() {
  // Each section fills in as its own call returns, so one slow upstream doesn't leave the whole panel empty.
  const section = <T,>(request: Promise<T>, apply: (value: T) => void) =>
    catchError(request).then(([error, value]) => {
      if (error) return error
      apply(value as T)
      return null
    })
  const errors = await Promise.all([
    section(listSettings(), (list) => {
      settings.value = Object.fromEntries(list.map(({ key, value }) => [key, value]))
      quotaLimit.value = String(settings.value.requests_quota_limit ?? 0)
      quotaDays.value = String(settings.value.requests_quota_days ?? 7)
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
async function copyWebhookValue(value: string) {
  const ok = await copyToClipboard(value)
  if (!ok) {
    notify.error(t('admin.requests.webhookCopyFailed'))
  } else {
    notify.success(t('admin.requests.webhookCopied'))
  }
}
async function rotateWebhook() {
  const confirmed = await openModal<boolean>(ConfirmModal, { props: { message: t('admin.requests.confirmRotateWebhook'), confirmLabel: t('admin.requests.rotateWebhook'), danger: true } }).catch(() => false)
  if (!confirmed) return
  const [error, credentials] = await catchError(rotateRequestWebhookCredentials())
  if (error) {
    notify.error(describeRequestError(error, t('admin.requests.saveError')))
  } else {
    webhookCredentials.value = credentials
    notify.success(t('admin.requests.webhookRotated'))
  }
}
async function saveGlobal(key: string, value: SettingRequestValue) {
  const [error] = await catchError(updateSetting(key, value))
  if (error) {
    notify.error(describeRequestError(error, t('admin.requests.saveError')))
  } else {
    settings.value[key] = value
    notify.success(t('admin.requests.saved'))
  }
}
async function openEditor(service?: RequestServiceView) {
  const saved = await openModal<boolean>(RequestServiceModal, { props: { service, libraries: libraries.value } }).catch(() => false)
  if (saved) await load()
}
async function removeService(id: string) {
  const confirmed = await openModal<boolean>(ConfirmModal, { props: { message: t('admin.requests.confirmDeleteService'), confirmLabel: t('admin.requests.removeService'), danger: true } }).catch(() => false)
  if (!confirmed) return
  const [error] = await catchError(deleteRequestService(id))
  if (error) {
    notify.error(describeRequestError(error))
  } else {
    await load()
  }
}
function setUserNumber(id: string, field: 'quotaLimit' | 'quotaDays', value: string) {
  overrides[id][field] = value === '' ? null : Number(value)
}
async function saveUser(id: string) {
  const [error] = await catchError(updateRequestUser(id, { canRequest: overrides[id].canRequest, autoApprove: overrides[id].autoApprove, quotaLimit: overrides[id].quotaLimit, quotaDays: overrides[id].quotaDays }))
  if (error) {
    notify.error(describeRequestError(error))
  } else {
    notify.success(t('admin.requests.saved'))
  }
}
onMounted(load)
</script>

<template>
  <div class="flex flex-col gap-6">
    <AdminSection :title="t('admin.requests.generalTitle')" :description="t('admin.requests.generalDescription')">
      <div class="flex flex-col gap-3">
        <p v-if="config && !config.tmdbConfigured" class="rounded border border-amber-300/20 bg-amber-300/[0.06] p-3 text-xs leading-5 text-amber-200">{{ t('admin.requests.tmdbWarning') }}</p>
        <p v-if="config && !config.discogsConfigured" class="rounded border border-amber-300/20 bg-amber-300/[0.06] p-3 text-xs leading-5 text-amber-200">{{ t('admin.requests.discogsWarning') }}</p>
        <div class="grid gap-x-10 divide-y divide-flixer-border lg:grid-cols-2 lg:divide-y-0">
          <div class="divide-y divide-flixer-border">
            <AdminToggle :model-value="Boolean(settings.requests_enabled)" :label="t('admin.requests.enabled')" :description="t('admin.requests.enabledHint')" @update:model-value="saveGlobal('requests_enabled', $event)" />
            <AdminToggle :model-value="settings.requests_movies_enabled !== false" :label="t('admin.requests.requests_movies_enabled')" @update:model-value="saveGlobal('requests_movies_enabled', $event)" />
            <AdminToggle :model-value="settings.requests_tv_enabled !== false" :label="t('admin.requests.requests_tv_enabled')" @update:model-value="saveGlobal('requests_tv_enabled', $event)" />
            <AdminToggle :model-value="settings.requests_music_enabled !== false" :label="t('admin.requests.requests_music_enabled')" @update:model-value="saveGlobal('requests_music_enabled', $event)" />
          </div>
          <div class="divide-y divide-flixer-border">
            <AdminToggle :model-value="Boolean(settings.requests_auto_approve)" :label="t('admin.requests.autoApprove')" @update:model-value="saveGlobal('requests_auto_approve', $event)" />
            <AdminToggle :model-value="settings.requests_default_can_request !== false" :label="t('admin.requests.defaultCanRequest')" @update:model-value="saveGlobal('requests_default_can_request', $event)" />
            <AdminToggle :model-value="Boolean(settings.requests_notify_admins)" :label="t('admin.requests.notifyAdmins')" @update:model-value="saveGlobal('requests_notify_admins', $event)" />
            <AdminToggle :model-value="Boolean(settings.requests_notify_users)" :label="t('admin.requests.notifyUsers')" @update:model-value="saveGlobal('requests_notify_users', $event)" />
          </div>
        </div>
        <div class="border-t border-flixer-border pt-4">
          <h3 class="text-sm font-medium">{{ t('admin.requests.quotaTitle') }}</h3>
          <div class="mt-2 grid max-w-md gap-3 sm:grid-cols-2">
            <label class="text-xs font-medium text-flixer-muted">{{ t('admin.requests.quotaLimit') }}<Input v-model="quotaLimit" type="number" min="0" :class="inputClass" @change="saveGlobal('requests_quota_limit', Number(quotaLimit))" /></label>
            <label class="text-xs font-medium text-flixer-muted">{{ t('admin.requests.quotaDays') }}<Input v-model="quotaDays" type="number" min="1" max="365" :class="inputClass" @change="saveGlobal('requests_quota_days', Number(quotaDays))" /></label>
          </div>
          <p class="mt-2 text-xs text-flixer-muted">{{ t('admin.requests.quotaHint') }}</p>
        </div>
      </div>
    </AdminSection>

    <AdminSection :title="t('admin.requests.servicesTitle')" :description="t('admin.requests.servicesDescription')">
      <template #actions
        ><UiButton type="button" variant="primary" size="sm" @click="openEditor()"><span aria-hidden="true">＋</span>{{ t('admin.requests.addService') }}</UiButton></template
      >
      <ul v-if="services.length" class="grid gap-3 md:grid-cols-2">
        <li v-for="service in services" :key="service.id" class="rounded border border-flixer-border bg-flixer-background/40 p-4 transition hover:border-white/20">
          <div class="flex items-start gap-3">
            <span class="grid size-10 shrink-0 place-items-center rounded border border-white/10 bg-white/[0.06] text-sm font-bold text-flixer-accent" :aria-label="service.kind">{{ service.kind === 'sonarr' ? 'S' : service.kind === 'radarr' ? 'R' : 'L' }}</span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="truncate text-sm font-semibold text-white">{{ service.name }}</h3>
                <span class="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-flixer-muted">{{ service.kind }}</span
                ><span v-if="service.isDefault" class="rounded-full border border-flixer-accent/25 bg-flixer-accent/10 px-2 py-0.5 text-[10px] font-semibold text-flixer-accent">{{ t('admin.requests.defaultService') }}</span
                ><span class="rounded-full border px-2 py-0.5 text-[10px] font-semibold" :class="service.enabled ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-200' : 'border-white/10 bg-white/[0.04] text-flixer-muted'">{{ service.enabled ? t('admin.requests.serviceEnabled') : t('admin.requests.serviceDisabled') }}</span>
              </div>
              <p class="mt-1 truncate text-xs text-flixer-muted">{{ service.url }}</p>
              <div class="mt-2 flex flex-wrap items-center gap-2">
                <span v-if="service.libraryId" class="rounded-full border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] text-flixer-muted">{{ t('admin.requests.library') }}: {{ service.libraryName || libraries.find((library) => library.id === service.libraryId)?.name }}</span
                ><span v-else class="rounded-full border border-amber-300/25 bg-amber-300/10 px-2 py-1 text-[10px] font-semibold text-amber-100">{{ t('admin.requests.notLinkedLibrary') }}</span
                ><span class="text-[11px] text-flixer-muted">{{ t('admin.requests.rootFolder') }}: {{ service.rootFolder }}</span>
              </div>
            </div>
          </div>
          <div v-if="webhookCredentials && service.enabled && service.libraryId" class="mt-4 rounded border border-flixer-border bg-black/10 p-3">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 class="text-xs font-semibold text-white">{{ t('admin.requests.webhookTitle') }}</h4>
                <p class="mt-1 text-[11px] leading-5 text-flixer-muted">{{ t('admin.requests.webhookHint') }}</p>
              </div>
              <UiButton type="button" variant="ghost" size="xs" class="text-flixer-accent" @click="copyWebhookValue(webhookUrl(service))">{{ t('admin.requests.copyWebhookUrl') }}</UiButton>
            </div>
            <label class="mt-3 block text-[11px] font-medium text-flixer-muted">{{ t('admin.requests.webhookUrl') }}<Input :model-value="webhookUrl(service)" readonly :class="inputClass" autocomplete="off" /></label>
            <div class="mt-2 grid gap-2 sm:grid-cols-2">
              <label class="text-[11px] font-medium text-flixer-muted">{{ t('admin.requests.webhookUsername') }}<Input :model-value="webhookCredentials.username" readonly :class="inputClass" autocomplete="off" /></label>
              <label class="text-[11px] font-medium text-flixer-muted">{{ t('admin.requests.webhookPassword') }}<Input :model-value="webhookCredentials.password" readonly :class="inputClass" autocomplete="off" /></label>
            </div>
          </div>
          <div class="mt-4 flex justify-end gap-2 border-t border-flixer-border pt-3">
            <UiButton type="button" variant="ghost" size="xs" @click="openEditor(service)">{{ t('admin.requests.editService') }}</UiButton><UiButton type="button" variant="danger" size="xs" @click="removeService(service.id)">{{ t('admin.requests.removeService') }}</UiButton>
          </div>
        </li>
      </ul>
      <p v-else class="rounded border border-dashed border-flixer-border px-4 py-8 text-center text-sm text-flixer-muted">{{ t('admin.requests.noServices') }}</p>
      <div v-if="webhookCredentials" class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded border border-amber-300/20 bg-amber-300/[0.05] p-3">
        <p class="max-w-3xl text-xs leading-5 text-amber-100/80">{{ t('admin.requests.webhookSecurity') }}</p>
        <UiButton type="button" variant="outline" size="xs" @click="rotateWebhook">{{ t('admin.requests.rotateWebhook') }}</UiButton>
      </div>
    </AdminSection>

    <AdminSection :title="t('admin.requests.usersTitle')" :description="t('admin.requests.usersDescription')">
      <div v-if="users.length" class="overflow-hidden rounded border border-flixer-border">
        <div class="overflow-x-auto">
          <table class="w-full min-w-[46rem] border-collapse text-left text-xs">
            <thead class="bg-flixer-background/60 text-[10px] uppercase tracking-wide text-flixer-muted">
              <tr>
                <th scope="col" class="px-3 py-3">{{ t('admin.requests.user') }}</th>
                <th scope="col" class="px-3 py-3">{{ t('admin.requests.canRequest') }}</th>
                <th scope="col" class="px-3 py-3">{{ t('admin.requests.autoApprove') }}</th>
                <th scope="col" class="px-3 py-3">{{ t('admin.requests.quotaLimit') }}</th>
                <th scope="col" class="px-3 py-3">{{ t('admin.requests.quotaDays') }}</th>
                <th scope="col" class="px-3 py-3">
                  <span class="sr-only">{{ t('common.save') }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="user in visibleUsers" :key="user.id" class="border-t border-flixer-border transition hover:bg-white/[0.025]">
                <th scope="row" class="px-3 py-2.5 font-medium text-white">
                  <span class="block max-w-44 truncate">{{ user.displayName || user.username }}</span
                  ><span class="mt-0.5 block font-normal text-flixer-muted">{{ user.username }}</span>
                </th>
                <td class="px-2 py-2">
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
                <td class="px-2 py-2">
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
                <td class="px-2 py-2"><Input :model-value="overrides[user.id].quotaLimit === null ? '' : String(overrides[user.id].quotaLimit)" :aria-label="`${t('admin.requests.quotaLimit')}: ${user.username}`" type="number" min="0" :class="inputClass" @update:model-value="setUserNumber(user.id, 'quotaLimit', String($event))" /></td>
                <td class="px-2 py-2"><Input :model-value="overrides[user.id].quotaDays === null ? '' : String(overrides[user.id].quotaDays)" :aria-label="`${t('admin.requests.quotaDays')}: ${user.username}`" type="number" min="1" max="365" :class="inputClass" @update:model-value="setUserNumber(user.id, 'quotaDays', String($event))" /></td>
                <td class="px-2 py-2">
                  <UiButton type="button" variant="secondary" size="xs" :aria-label="`${t('common.save')}: ${user.username}`" @click="saveUser(user.id)">{{ t('common.save') }}</UiButton>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <InfiniteScrollSentinel :has-more="hasMoreUsers" :set-sentinel="setUsersSentinel" />
      </div>
      <p v-else class="rounded border border-dashed border-flixer-border px-4 py-8 text-center text-sm text-flixer-muted">{{ t('admin.requests.noUsers') }}</p>
    </AdminSection>
  </div>
</template>
