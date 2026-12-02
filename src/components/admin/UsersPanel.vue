<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { Input } from '@ui-sdk/vue/input'
import { computed, onMounted, ref } from 'vue'
import UiButton from '../ui/UiButton.vue'
import UiCheckbox from '../ui/UiCheckbox.vue'
import UiSelect from '../ui/UiSelect.vue'
import { useI18n } from 'vue-i18n'
import AdminSkeleton from './AdminSkeleton.vue'
import { deleteAdminUser, listAdminLinkedAccounts, listAdminUsers, listSettings, revokeAdminUserSessions, updateAdminUser, type AdminUser, type AdminUserChanges, type PublicLinkedAccount, type ServerSetting } from '../../api'
import { getMailStatus } from '../../api/mail'
import { confirmAction } from '../../composables/confirm'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { useWindowedList } from '../../composables/useWindowedList'
import { catchError } from '../../utils/catchError'
import InfiniteScrollSentinel from '../ui/InfiniteScrollSentinel.vue'
import UserAvatar from '../ui/UserAvatar.vue'
import AdminSection from './AdminSection.vue'
import CreateUserModal from './CreateUserModal.vue'
import AccessControlsModal from './AccessControlsModal.vue'
import EditUserModal from './EditUserModal.vue'
import StatusPill from './StatusPill.vue'
import UserPaymentsModal from './UserPaymentsModal.vue'
import UserPoliciesModal from './UserPoliciesModal.vue'
import LoginSecuritySection from './LoginSecuritySection.vue'
import { usePayments } from '../../composables/usePayments'
import { runUserBatch } from './userBatch'

const props = withDefaults(defineProps<{ standalone?: boolean }>(), { standalone: false })

const { t, locale } = useI18n()
const payments = usePayments()

const users = ref<AdminUser[]>([])
const linkedByUser = ref<Record<string, PublicLinkedAccount[]>>({})
const settingsValues = ref<ServerSetting[]>([])
const isLoading = ref(true)
const loadError = ref('')
const query = ref('')
const selectedIds = ref<string[]>([])
let selectionAnchor: string | null = null
const bulkAction = ref('')
const bulkBusy = ref(false)
const bulkErrors = ref<Array<{ name: string; message: string }>>([])
const registrationEnabled = ref(true)
const smtpConfigured = ref(false)
const verificationEnabled = ref(true)
const quickConnectEnabled = ref(false)


const filtered = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return users.value.filter((user) => {
    const origin = user.invited ? `invited ${user.invite?.serverType ?? ''} ${user.invite?.serverName ?? ''} ${user.invite?.code ?? ''}` : 'flixer'
    return `${user.displayName} ${user.username} ${user.email ?? ''} ${origin}`.toLowerCase().includes(needle)
  })
})
const { visibleItems: visibleUsers, hasMore: hasMoreUsers, setSentinel: setUsersSentinel } = useWindowedList(filtered, 30)

function accountServerLabel(user: AdminUser): string {
  const invite = user.invite
  if (!invite || invite.serverType === 'flixer') return t('admin.invites.types.flixer')
  const typeLabel = t(`admin.invites.types.${invite.serverType}`)
  if (!invite.serverName || invite.serverName.trim().toLowerCase() === typeLabel.toLowerCase()) return typeLabel
  return `${typeLabel} · ${invite.serverName}`
}
const selectableVisible = computed(() => filtered.value.filter((user) => !user.current))
const selectedUsers = computed(() => users.value.filter((user) => !user.current && selectedIds.value.includes(user.id)))
const allVisibleSelected = computed(() => selectableVisible.value.length > 0 && selectableVisible.value.every((user) => selectedIds.value.includes(user.id)))

const bulkChanges = computed<Record<string, AdminUserChanges>>(() => ({
  makeAdmin: { role: 'admin' },
  makeUser: { role: 'user' },
  enable: { disabled: false },
  disable: { disabled: true },
  ...(props.standalone ? {} : {
    originalInherit: { originalAccess: 'inherit' },
    originalAllow: { originalAccess: 'allow' },
    originalDeny: { originalAccess: 'deny' },
  }),
}))
const bulkActions = computed(() => [...Object.keys(bulkChanges.value), 'revokeSessions', 'delete'])

const lastShiftClick = ref(false)

function selectVisible(checked: boolean) {
  selectionAnchor = null
  const visible = new Set(selectableVisible.value.map((user) => user.id))
  selectedIds.value = checked
    ? [...new Set([...selectedIds.value, ...visible])]
    : selectedIds.value.filter((id) => !visible.has(id))
}

function selectUser(user: AdminUser, checked: boolean, shiftKey = false) {
  const visible = selectableVisible.value
  const currentIndex = visible.findIndex((item) => item.id === user.id)
  const anchorIndex = visible.findIndex((item) => item.id === selectionAnchor)
  const range = shiftKey && anchorIndex !== -1 && currentIndex !== -1
    ? visible.slice(Math.min(anchorIndex, currentIndex), Math.max(anchorIndex, currentIndex) + 1)
    : [user]
  const selected = new Set(selectedIds.value)
  for (const item of range) {
    if (checked) selected.add(item.id)
    else selected.delete(item.id)
  }
  selectedIds.value = [...selected]
  selectionAnchor = user.id
}

function clearSelection() {
  selectedIds.value = []
  selectionAnchor = null
}

async function applyBulkAction() {
  const targets = [...selectedUsers.value]
  const action = bulkAction.value
  if (bulkBusy.value || !targets.length || !bulkActions.value.includes(action)) return
  bulkBusy.value = true
  try {
    const confirmed = await confirmAction(t('admin.users.bulk.confirm', {
      action: t(`admin.users.bulk.actions.${action}`),
      count: targets.length,
      users: targets.map((user) => user.username).join(', '),
    }), { danger: action === 'delete' || action === 'disable' || action === 'revokeSessions' })
    if (!confirmed) return
    bulkErrors.value = []
    const result = await runUserBatch(targets, (user) => {
      if (action === 'delete') return deleteAdminUser(user.id)
      if (action === 'revokeSessions') return revokeAdminUserSessions(user.id)
      return updateAdminUser(user.id, bulkChanges.value[action])
    })
    selectedIds.value = result.failed.map(({ user }) => user.id)
    bulkErrors.value = result.failed.map(({ user, error }) => ({
      name: user.username,
      message: describeRequestError(error, t('admin.users.bulk.error')),
    }))
    if (result.failed.length) {
      notify.error(t('admin.users.bulk.partial', { succeeded: result.succeeded.length, failed: result.failed.length }))
    } else {
      notify.success(t('admin.users.bulk.success', { count: result.succeeded.length }))
      bulkAction.value = ''
    }
    await load()
  } finally {
    bulkBusy.value = false
  }
}

type Status = 'active' | 'unverified' | 'disabled'
const statusTone = { active: 'good', unverified: 'warn', disabled: 'bad' } as const
const statusOf = (user: AdminUser): Status => (user.disabled ? 'disabled' : !user.emailVerified ? 'unverified' : 'active')

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
]

function relativeTime(iso: string | null) {
  if (!iso) return t('admin.users.never')
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000
  if (Math.abs(seconds) < 60) return t('admin.users.justNow')
  const [unit, size] = UNITS.find(([, s]) => Math.abs(seconds) >= s) ?? UNITS[2]
  return new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' }).format(Math.round(seconds / size), unit)
}

async function load() {
  try {
    const [error, result] = await catchError(Promise.all([listAdminUsers(), listSettings(), getMailStatus().catch(() => null), listAdminLinkedAccounts().catch(() => [] as PublicLinkedAccount[])]))
    if (error) {
      console.error('[users] failed to load', error)
      loadError.value = describeRequestError(error, t('admin.users.loadError'))
    } else {
      const [list, settings, mail, linked] = result
      users.value = list
      const grouped: Record<string, PublicLinkedAccount[]> = {}
      for (const item of linked ?? []) {
        ;(grouped[item.userId] ??= []).push(item)
      }
      linkedByUser.value = grouped
      settingsValues.value = settings
      selectionAnchor = null
      selectedIds.value = selectedIds.value.filter((id) => list.some((user) => user.id === id && !user.current))
      registrationEnabled.value = settings.find((setting) => setting.key === 'registration_enabled')?.value !== false
      const host = settings.find((setting) => setting.key === 'smtp_host')?.value
      smtpConfigured.value = Boolean(mail?.outboundReady) || (typeof host === 'string' && host.trim() !== '')
      const policy = settings.find((setting) => setting.key === 'original_quality_access')?.value
      originalAccess.value = policy === 'everyone' || policy === 'nobody' ? policy : 'admins'
      restrictedDisplay.value = settings.find((setting) => setting.key === 'restricted_media_display')?.value === 'locked' ? 'locked' : 'hidden'
      verificationEnabled.value = settings.find((setting) => setting.key === 'email_verification_required')?.value !== false
      quickConnectEnabled.value = settings.find((setting) => setting.key === 'quick_connect_enabled')?.value === true
      loadError.value = ''
    }
  } finally {
    isLoading.value = false
  }
}

async function openEdit(user: AdminUser) {
  const refresh = await openModal<boolean>(EditUserModal, { props: { user, standalone: props.standalone } }).catch(() => false)
  if (refresh) await load()
}

async function openPayments(user: AdminUser) {
  await openModal<boolean>(UserPaymentsModal, { props: { user } }).catch(() => false)
}

async function openAccess(user: AdminUser) {
  await openModal<boolean>(AccessControlsModal, { props: { user } }).catch(() => false)
}

async function openCreate() {
  const refresh = await openModal<boolean>(CreateUserModal).catch(() => false)
  if (refresh) await load()
}

async function openPolicies() {
  const changed = await openModal<boolean>(UserPoliciesModal, {
    props: {
      registrationEnabled: registrationEnabled.value,
      verificationEnabled: verificationEnabled.value,
      smtpConfigured: smtpConfigured.value,
      quickConnectEnabled: quickConnectEnabled.value,
      restrictedDisplay: restrictedDisplay.value,
      originalAccess: originalAccess.value,
    },
  }).catch(() => false)
  if (changed) await load()
}

const originalAccess = ref('admins')
const restrictedDisplay = ref<'hidden' | 'locked'>('hidden')

onMounted(() => {
  void payments.load()
  void load()
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <AdminSection :title="t('admin.users.title')" :description="t('admin.users.description')" icon="lucide:users">
      <template #actions>
        <StatusPill tone="accent">{{ t('admin.users.usersCount', { count: users.length }) }}</StatusPill>
        <Input v-model="query" type="search" :placeholder="t('admin.users.searchPlaceholder')" :disabled="bulkBusy" class="h-9 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-xs text-flixer-text placeholder:text-flixer-muted/70 outline-none transition focus:border-flixer-accent/60" />
        <UiButton type="button" variant="primary" size="xs" :disabled="bulkBusy" @click="openCreate">{{ t('admin.users.addUser') }}</UiButton>
      </template>

      <p v-if="loadError" role="alert" class="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ loadError }}</p>
      <div v-if="selectedUsers.length" class="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-flixer-accent/30 bg-flixer-primary/10 px-3 py-2.5">
        <span class="mr-2 text-xs font-semibold" aria-live="polite">{{ t('admin.users.bulk.selected', { count: selectedUsers.length }) }}</span>
        <UiSelect
          v-model="bulkAction"
          :aria-label="t('admin.users.bulk.action')"
          :disabled="bulkBusy"
          :options="[
            { value: '', label: t('admin.users.bulk.chooseAction') },
            ...bulkActions.map((action) => ({ value: action, label: t(`admin.users.bulk.actions.${action}`) })),
          ]"
        />
        <UiButton type="button" variant="primary" size="xs" :disabled="bulkBusy || !bulkAction" @click="applyBulkAction">{{ bulkBusy ? t('admin.users.bulk.applying') : t('admin.users.bulk.apply') }}</UiButton>
        <UiButton type="button" variant="secondary" size="xs" :disabled="bulkBusy" @click="clearSelection">{{ t('admin.users.bulk.clear') }}</UiButton>
      </div>
      <div v-if="bulkErrors.length" role="alert" class="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
        <p>{{ t('admin.users.bulk.failedUsers') }}</p>
        <ul class="mt-1 list-inside list-disc"><li v-for="failure in bulkErrors" :key="failure.name">{{ failure.name }}: {{ failure.message }}</li></ul>
      </div>
      <AdminSkeleton v-if="isLoading" variant="table" :rows="3" />
      <template v-else>
        <div class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
          <table class="w-full min-w-160 border-collapse text-left text-xs">
            <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
              <tr>
                <th class="w-10 px-3 py-2.5"><UiCheckbox :model-value="allVisibleSelected" :disabled="bulkBusy || !selectableVisible.length" :aria-label="t('admin.users.bulk.selectVisible')" @update:model-value="selectVisible" /></th>
                <th class="px-3 py-2.5 font-semibold">{{ t('admin.users.user') }}</th>
                <th class="px-3 py-2.5 font-semibold">{{ t('admin.users.accountOrigin') }}</th>
                <th class="px-3 py-2.5 font-semibold">{{ t('admin.users.role') }}</th>
                <th class="px-3 py-2.5 font-semibold">{{ t('admin.users.status') }}</th>
                <th class="px-3 py-2.5 font-semibold">{{ t('admin.users.passkeys') }}</th>
                <th class="px-3 py-2.5 font-semibold">{{ t('admin.users.lastActive') }}</th>
                <th class="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-flixer-border/40">
              <tr v-for="user in visibleUsers" :key="user.id" class="transition hover:bg-white/[0.02]">
                <td class="px-3 py-2.5" @click.capture="(e: MouseEvent) => { lastShiftClick = e.shiftKey }"><UiCheckbox :model-value="selectedIds.includes(user.id)" :disabled="bulkBusy || user.current" :aria-label="t('admin.users.bulk.selectUser', { name: user.username })" :title="user.current ? t('admin.users.bulk.currentAccount') : undefined" @update:model-value="selectUser(user, $event, lastShiftClick)" /></td>
                <td class="px-3 py-2.5">
                  <div class="flex items-center gap-3">
                    <div class="size-8 shrink-0 overflow-hidden rounded-lg text-xs"><UserAvatar :avatar-url="user.avatarUrl" :name="user.displayName" /></div>
                    <div>
                      <p class="font-semibold text-flixer-text">
                        {{ user.displayName }} <span v-if="user.current" class="ml-1 text-[11px] font-normal text-flixer-muted">({{ t('admin.users.you') }})</span>
                      </p>
                      <p class="text-[11px] text-flixer-muted">
                        {{ user.username }}<template v-if="user.email"> · {{ user.email }}</template>
                      </p>
                    </div>
                  </div>
                </td>
                <td class="px-3 py-2.5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <StatusPill v-if="user.invited" tone="accent">{{ t('admin.users.invitedBadge') }}</StatusPill>
                    <StatusPill :tone="user.invite && user.invite.serverType !== 'flixer' ? 'good' : 'neutral'">{{ accountServerLabel(user) }}</StatusPill>
                    <StatusPill
                      v-for="acct in linkedByUser[user.id] ?? []"
                      :key="acct.id"
                      :tone="acct.status === 'failed' ? 'bad' : acct.status === 'completed' ? 'good' : 'warn'"
                      :title="acct.error ?? `${acct.serverName} (${acct.status})`"
                    >
                      {{ t(`admin.invites.types.${acct.serverType}`) }} · {{ acct.serverName }}
                    </StatusPill>
                  </div>
                </td>
                <td class="px-3 py-2.5">
                  <StatusPill :tone="user.role === 'admin' ? 'accent' : 'neutral'">{{ user.role === 'admin' ? t('admin.users.administrator') : t('admin.users.user') }}</StatusPill>
                </td>
                <td class="px-3 py-2.5">
                  <StatusPill :tone="statusTone[statusOf(user)]">{{ t(`admin.users.statuses.${statusOf(user)}`) }}</StatusPill>
                </td>
                <td class="px-3 py-2.5 font-mono text-flixer-muted">{{ user.passkeys }}</td>
                <td class="px-3 py-2.5 text-flixer-muted">{{ relativeTime(user.lastActiveAt) }}</td>
                <td class="px-4 py-2.5 text-right">
                  <div class="flex justify-end gap-1.5">
                    <UiButton v-if="!props.standalone" type="button" variant="secondary" size="xs" :disabled="bulkBusy" :aria-label="t('admin.access.manage', { name: user.displayName })" @click="openAccess(user)"><Icon icon="lucide:shield-check" class="size-3.5" aria-hidden="true" />{{ t('admin.access.manageShort') }}</UiButton>
                    <UiButton v-if="payments.active.value" type="button" variant="secondary" size="xs" :disabled="bulkBusy" :aria-label="t('payments.admin.userPayments.manage', { name: user.displayName || user.username })" @click="openPayments(user)"><Icon icon="lucide:credit-card" class="size-3.5" aria-hidden="true" />{{ t('payments.admin.userPayments.button') }}</UiButton>
                    <UiButton type="button" variant="secondary" size="xs" :disabled="bulkBusy" @click="openEdit(user)">{{ t('admin.users.edit') }}</UiButton>
                  </div>
                </td>
              </tr>
              <tr v-if="filtered.length === 0">
                <td colspan="8" class="py-8 text-center text-flixer-muted">{{ users.length === 0 ? t('admin.users.noUsers') : t('admin.users.noSearchMatches') }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <InfiniteScrollSentinel :has-more="hasMoreUsers" :set-sentinel="setUsersSentinel" />
      </template>
    </AdminSection>

    <AdminSection v-if="!props.standalone" :title="t('admin.users.policiesTitle')" :description="t('admin.users.policiesDescription')" icon="lucide:sliders-horizontal">
      <template #actions>
        <UiButton type="button" variant="primary" size="xs" :disabled="isLoading" @click="openPolicies">{{ t('admin.users.configurePolicies') }}</UiButton>
      </template>

      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.users.allowPublicRegistration') }}</p>
          <p class="mt-1.5"><StatusPill :tone="registrationEnabled ? 'good' : 'neutral'">{{ registrationEnabled ? t('common.enabled') : t('common.disabled') }}</StatusPill></p>
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.users.requireEmailVerification') }}</p>
          <p class="mt-1.5"><StatusPill :tone="smtpConfigured && verificationEnabled ? 'good' : 'neutral'">{{ smtpConfigured && verificationEnabled ? t('common.enabled') : t('common.disabled') }}</StatusPill></p>
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.users.quickConnectTitle') }}</p>
          <p class="mt-1.5"><StatusPill :tone="quickConnectEnabled ? 'good' : 'neutral'">{{ quickConnectEnabled ? t('common.enabled') : t('common.disabled') }}</StatusPill></p>
        </div>
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
          <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.users.originalAccess') }}</p>
          <p class="mt-1.5 text-sm font-semibold text-flixer-text">
            {{ originalAccess === 'everyone' ? t('admin.users.originalAccessEveryone') : originalAccess === 'nobody' ? t('admin.users.originalAccessNobody') : t('admin.users.originalAccessAdmins') }}
          </p>
        </div>
      </div>
    </AdminSection>

    <LoginSecuritySection :settings="settingsValues" :loading="isLoading" />
  </div>
</template>
