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

const { t } = useI18n()

const users = ref<AdminUser[]>([])
const title = ref('')
const body = ref('')
const url = ref('')
const everyone = ref(true)
const selected = ref<string[]>([])
const query = ref('')
const isSending = ref(false)

const inputClass = 'w-full h-11 rounded border border-flixer-border bg-flixer-surface/50 px-3.5 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60'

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
  <AdminSection :title="t('admin.notifications.settings.title')" :description="t('admin.notifications.settings.description')">
    <div class="flex max-w-xl flex-col gap-4">
      <div class="flex flex-col divide-y divide-flixer-border">
        <AdminToggle :model-value="enabled" :label="t('admin.notifications.settings.enabled')" :description="t('admin.notifications.settings.enabledHelp')" @update:model-value="setEnabled" />
        <AdminToggle :model-value="newMediaEnabled" :label="t('admin.notifications.settings.newMedia')" :description="t('admin.notifications.settings.newMediaHelp')" @update:model-value="setNewMedia" />
      </div>

      <fieldset class="flex flex-col gap-2 text-sm">
        <legend class="mb-1 font-medium">{{ t('admin.notifications.settings.prompt') }}</legend>
        <RadioGroup :model-value="promptMode" class="flex flex-col gap-2" @update:model-value="setPromptMode($event as 'button' | 'load')">
          <label class="flex cursor-pointer items-start gap-2">
            <Radio value="button" class="mt-1 size-4 rounded-full border border-flixer-border data-[state=checked]:border-flixer-accent data-[state=checked]:bg-flixer-accent" />
            <span>{{ t('admin.notifications.settings.promptButton') }}<span class="block text-xs text-flixer-muted">{{ t('admin.notifications.settings.promptButtonHelp') }}</span></span>
          </label>
          <label class="flex cursor-pointer items-start gap-2">
            <Radio value="load" class="mt-1 size-4 rounded-full border border-flixer-border data-[state=checked]:border-flixer-accent data-[state=checked]:bg-flixer-accent" />
            <span>{{ t('admin.notifications.settings.promptLoad') }}<span class="block text-xs text-flixer-muted">{{ t('admin.notifications.settings.promptLoadHelp') }}</span></span>
          </label>
        </RadioGroup>
      </fieldset>

      <form class="flex flex-col gap-1 text-sm" @submit.prevent="saveSubject">
        <label for="vapid-subject">{{ t('admin.notifications.settings.subject') }}</label>
        <div class="flex gap-2">
          <Input id="vapid-subject" v-model="subject" placeholder="mailto:admin@example.com" :class="inputClass" />
          <UiButton type="submit" variant="primary" size="sm" :disabled="isSavingSubject || subject.trim() === savedSubject" class="shrink-0">{{ t('admin.notifications.settings.save') }}</UiButton>
        </div>
        <span class="text-xs text-flixer-muted">{{ t('admin.notifications.settings.subjectHelp') }}</span>
      </form>
    </div>
  </AdminSection>

  <AdminSection :title="t('admin.notifications.title')" :description="t('admin.notifications.description')">
    <form class="flex max-w-xl flex-col gap-4" @submit.prevent="send">
      <label class="flex flex-col gap-1 text-sm">
        {{ t('admin.notifications.titleLabel') }}
        <Input v-model="title" maxlength="120" required :class="inputClass" />
      </label>
      <UiTextarea v-model="body" :label="t('admin.notifications.bodyLabel')" maxlength="500" rows="3" required />
      <label class="flex flex-col gap-1 text-sm">
        {{ t('admin.notifications.urlLabel') }}
        <Input v-model="url" placeholder="/search" :class="inputClass" />
        <span class="text-xs" :class="urlValid ? 'text-flixer-muted' : 'text-red-400'">{{ urlValid ? t('admin.notifications.urlHelp') : t('admin.notifications.invalidUrl') }}</span>
      </label>

      <fieldset class="flex flex-col gap-2 text-sm">
        <legend class="mb-1">{{ t('admin.notifications.recipients') }}</legend>
        <RadioGroup :model-value="everyone ? 'everyone' : 'selected'" class="flex flex-col gap-2" @update:model-value="everyone = $event === 'everyone'">
          <label class="flex cursor-pointer items-center gap-2">
            <Radio value="everyone" class="size-4 rounded-full border border-flixer-border data-[state=checked]:border-flixer-accent data-[state=checked]:bg-flixer-accent" />
            {{ t('admin.notifications.everyone') }}
          </label>
          <label class="flex cursor-pointer items-center gap-2">
            <Radio value="selected" class="size-4 rounded-full border border-flixer-border data-[state=checked]:border-flixer-accent data-[state=checked]:bg-flixer-accent" />
            {{ t('admin.notifications.selected') }}
          </label>
        </RadioGroup>
      </fieldset>

      <div v-if="!everyone" class="flex flex-col gap-2">
        <Input v-model="query" type="search" :placeholder="t('admin.notifications.searchUsers')" :class="inputClass" />
        <p class="text-xs text-flixer-muted">{{ selected.length === 0 ? t('admin.notifications.noUsers') : t('admin.notifications.selectedCount', { count: selected.length }) }}</p>
        <ul class="max-h-60 overflow-y-auto rounded border border-flixer-border">
          <li v-for="user in filtered" :key="user.id" class="flex items-center gap-3 px-3 py-2 text-sm transition hover:bg-white/5">
            <UiCheckbox :model-value="selected.includes(user.id)" :label="user.displayName" @update:model-value="toggle(user.id)" />
            <span class="text-xs text-flixer-muted">{{ user.username }}</span>
          </li>
        </ul>
      </div>

      <div>
        <UiButton type="submit" variant="primary" size="sm" :disabled="!canSend">
          {{ isSending ? t('admin.notifications.sending') : t('admin.notifications.send') }}
        </UiButton>
      </div>
    </form>
  </AdminSection>
  </div>
</template>
