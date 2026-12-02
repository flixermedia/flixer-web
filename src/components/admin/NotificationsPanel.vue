<script setup lang="ts">
import { Input } from '@ui-sdk/vue/input'
import { Radio, RadioGroup } from '@ui-sdk/vue/radio'
import { computed, onMounted, ref } from 'vue'
import UiButton from '../ui/UiButton.vue'
import UiCheckbox from '../ui/UiCheckbox.vue'
import UiTextarea from '../ui/UiTextarea.vue'
import { useI18n } from 'vue-i18n'
import { listAdminUsers, listSettings, sendAdminNotification, updateSetting, type AdminUser, type SettingRequestValue } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'
import StatusPill from './StatusPill.vue'

const { t } = useI18n()

const users = ref<AdminUser[]>([])
const title = ref('')
const body = ref('')
const url = ref('')
const everyone = ref(true)
const selected = ref<string[]>([])
const query = ref('')
const isSending = ref(false)

const inputClass = 'w-full h-10 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-sm text-flixer-text outline-none transition placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60'

const filtered = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return users.value.filter((user) => `${user.displayName} ${user.username}`.toLowerCase().includes(needle))
})

const urlValid = computed(() => url.value.trim() === '' || (url.value.trim().startsWith('/') && !url.value.trim().startsWith('//')))
const canSend = computed(() => title.value.trim() !== '' && body.value.trim() !== '' && urlValid.value && (everyone.value || selected.value.length > 0) && !isSending.value)

const enabled = ref(true)
const newMediaEnabled = ref(true)
const promptMode = ref<'button' | 'load'>('button')
const subject = ref('')
const savedSubject = ref('')
const isSavingSubject = ref(false)

async function saveSetting(key: string, value: SettingRequestValue, revert: () => void) {
  const [error] = await catchError(updateSetting(key, value))
  if (error) {
    revert()
    notify.error(describeRequestError(error))
  }
}

function setEnabled(value: boolean) {
  const previous = enabled.value
  enabled.value = value
  void saveSetting('notifications_enabled', value, () => (enabled.value = previous))
}

function setNewMedia(value: boolean) {
  const previous = newMediaEnabled.value
  newMediaEnabled.value = value
  void saveSetting('notifications_new_media_enabled', value, () => (newMediaEnabled.value = previous))
}

function setPromptMode(value: 'button' | 'load') {
  const previous = promptMode.value
  promptMode.value = value
  void saveSetting('notifications_permission_prompt', value, () => (promptMode.value = previous))
}

async function saveSubject() {
  isSavingSubject.value = true
  try {
    const [error] = await catchError(updateSetting('notifications_vapid_subject', subject.value.trim()))
    if (error) {
      notify.error(describeRequestError(error))
    } else {
      savedSubject.value = subject.value.trim()
      notify.success(t('admin.notifications.settings.saved'))
    }
  } finally {
    isSavingSubject.value = false
  }
}

onMounted(async () => {
  const [error, result] = await catchError(Promise.all([listAdminUsers(), listSettings()]))
  if (error) {
    notify.error(describeRequestError(error))
  } else {
    const [list, settings] = result
    users.value = list
    const value = (key: string) => settings.find((setting) => setting.key === key)?.value
    enabled.value = value('notifications_enabled') !== false
    newMediaEnabled.value = value('notifications_new_media_enabled') !== false
    promptMode.value = value('notifications_permission_prompt') === 'load' ? 'load' : 'button'
    const stored = value('notifications_vapid_subject')
    subject.value = savedSubject.value = typeof stored === 'string' ? stored : ''
  }
})

function toggle(id: string) {
  selected.value = selected.value.includes(id) ? selected.value.filter((value) => value !== id) : [...selected.value, id]
}

async function send() {
  if (!canSend.value) return
  isSending.value = true
  try {
    const [error, result] = await catchError(sendAdminNotification({
      title: title.value.trim(),
      body: body.value.trim(),
      url: url.value.trim() || undefined,
      userIds: everyone.value ? undefined : selected.value,
    }))
    if (error) {
      notify.error(describeRequestError(error))
    } else {
      notify.success(t('admin.notifications.sent', { recipients: result.recipients, pushed: result.pushed }))
      title.value = ''
      body.value = ''
      url.value = ''
    }
  } finally {
    isSending.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <AdminSection :title="t('admin.notifications.settings.title')" :description="t('admin.notifications.settings.description')" icon="lucide:bell-ring">
      <template #actions>
        <StatusPill :tone="enabled ? 'good' : 'neutral'">
          {{ enabled ? t('common.enabled') : t('common.disabled') }}
        </StatusPill>
      </template>

      <div class="grid gap-4 lg:grid-cols-2">
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
          <div class="divide-y divide-flixer-border/40">
            <AdminToggle :model-value="enabled" :label="t('admin.notifications.settings.enabled')" :description="t('admin.notifications.settings.enabledHelp')" @update:model-value="setEnabled" />
            <AdminToggle :model-value="newMediaEnabled" :label="t('admin.notifications.settings.newMedia')" :description="t('admin.notifications.settings.newMediaHelp')" @update:model-value="setNewMedia" />
          </div>
        </div>

        <div class="space-y-4 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
          <fieldset class="flex flex-col gap-2.5 text-sm">
            <legend class="mb-1 text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('admin.notifications.settings.prompt') }}</legend>
            <RadioGroup :model-value="promptMode" class="flex flex-col gap-2" @update:model-value="setPromptMode($event as 'button' | 'load')">
              <label class="flex cursor-pointer items-start gap-2.5 rounded-lg border border-flixer-border/50 bg-flixer-surface/30 p-3 transition hover:border-flixer-border">
                <Radio value="button" class="mt-0.5 size-4 shrink-0 rounded-full border border-flixer-border data-[state=checked]:border-flixer-accent data-[state=checked]:bg-flixer-accent" />
                <span><span class="block text-sm font-medium">{{ t('admin.notifications.settings.promptButton') }}</span><span class="mt-0.5 block text-xs text-flixer-muted">{{ t('admin.notifications.settings.promptButtonHelp') }}</span></span>
              </label>
              <label class="flex cursor-pointer items-start gap-2.5 rounded-lg border border-flixer-border/50 bg-flixer-surface/30 p-3 transition hover:border-flixer-border">
                <Radio value="load" class="mt-0.5 size-4 shrink-0 rounded-full border border-flixer-border data-[state=checked]:border-flixer-accent data-[state=checked]:bg-flixer-accent" />
                <span><span class="block text-sm font-medium">{{ t('admin.notifications.settings.promptLoad') }}</span><span class="mt-0.5 block text-xs text-flixer-muted">{{ t('admin.notifications.settings.promptLoadHelp') }}</span></span>
              </label>
            </RadioGroup>
          </fieldset>

          <form class="flex flex-col gap-1.5 border-t border-flixer-border/40 pt-3 text-xs font-medium text-flixer-muted" @submit.prevent="saveSubject">
            <label for="vapid-subject">{{ t('admin.notifications.settings.subject') }}</label>
            <div class="flex gap-2">
              <Input id="vapid-subject" v-model="subject" placeholder="mailto:admin@example.com" :class="inputClass" />
              <UiButton type="submit" variant="primary" size="sm" :disabled="isSavingSubject || subject.trim() === savedSubject" class="shrink-0">{{ t('admin.notifications.settings.save') }}</UiButton>
            </div>
            <span class="font-normal text-flixer-muted">{{ t('admin.notifications.settings.subjectHelp') }}</span>
          </form>
        </div>
      </div>
    </AdminSection>

    <AdminSection :title="t('admin.notifications.title')" :description="t('admin.notifications.description')" icon="lucide:send">
      <form class="grid gap-5 lg:grid-cols-2" @submit.prevent="send">
        <div class="flex flex-col gap-4 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
          <label class="flex flex-col gap-1.5 text-xs font-medium text-flixer-muted">
            {{ t('admin.notifications.titleLabel') }}
            <Input v-model="title" maxlength="120" required :class="inputClass" />
          </label>
          <UiTextarea v-model="body" :label="t('admin.notifications.bodyLabel')" maxlength="500" rows="3" required />
          <label class="flex flex-col gap-1.5 text-xs font-medium text-flixer-muted">
            {{ t('admin.notifications.urlLabel') }}
            <Input v-model="url" placeholder="/search" :class="inputClass" />
            <span class="font-normal" :class="urlValid ? 'text-flixer-muted' : 'text-red-400'">{{ urlValid ? t('admin.notifications.urlHelp') : t('admin.notifications.invalidUrl') }}</span>
          </label>
        </div>

        <div class="flex flex-col justify-between gap-4 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
          <div class="space-y-3">
            <fieldset class="flex flex-col gap-2 text-sm">
              <legend class="mb-1 text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('admin.notifications.recipients') }}</legend>
              <RadioGroup :model-value="everyone ? 'everyone' : 'selected'" class="grid gap-2 sm:grid-cols-2" @update:model-value="everyone = $event === 'everyone'">
                <label class="flex cursor-pointer items-center gap-2 rounded-lg border border-flixer-border/60 bg-flixer-surface/30 px-3 py-2.5 text-xs font-medium transition hover:border-flixer-border">
                  <Radio value="everyone" class="size-4 shrink-0 rounded-full border border-flixer-border data-[state=checked]:border-flixer-accent data-[state=checked]:bg-flixer-accent" />
                  {{ t('admin.notifications.everyone') }}
                </label>
                <label class="flex cursor-pointer items-center gap-2 rounded-lg border border-flixer-border/60 bg-flixer-surface/30 px-3 py-2.5 text-xs font-medium transition hover:border-flixer-border">
                  <Radio value="selected" class="size-4 shrink-0 rounded-full border border-flixer-border data-[state=checked]:border-flixer-accent data-[state=checked]:bg-flixer-accent" />
                  {{ t('admin.notifications.selected') }}
                </label>
              </RadioGroup>
            </fieldset>

            <div v-if="!everyone" class="flex flex-col gap-2">
              <Input v-model="query" type="search" :placeholder="t('admin.notifications.searchUsers')" :class="inputClass" />
              <p class="text-xs text-flixer-muted">{{ selected.length === 0 ? t('admin.notifications.noUsers') : t('admin.notifications.selectedCount', { count: selected.length }) }}</p>
              <ul class="max-h-52 divide-y divide-flixer-border/40 overflow-y-auto rounded-lg border border-flixer-border/70 bg-flixer-surface/30">
                <li v-for="user in filtered" :key="user.id" class="flex items-center justify-between gap-3 px-3 py-2 text-xs transition hover:bg-white/[0.03]">
                  <UiCheckbox :model-value="selected.includes(user.id)" :label="user.displayName" @update:model-value="toggle(user.id)" />
                  <span class="font-mono text-[11px] text-flixer-muted">{{ user.username }}</span>
                </li>
              </ul>
            </div>
          </div>

          <div class="flex justify-end border-t border-flixer-border/40 pt-3">
            <UiButton type="submit" variant="primary" size="sm" :disabled="!canSend">
              {{ isSending ? t('admin.notifications.sending') : t('admin.notifications.send') }}
            </UiButton>
          </div>
        </div>
      </form>
    </AdminSection>
  </div>
</template>
