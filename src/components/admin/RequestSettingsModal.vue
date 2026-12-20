<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { Input } from '@ui-sdk/vue/input'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { updateSetting, type SettingRequestValue } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import AdminToggle from './AdminToggle.vue'

defineOptions({ modalGroup: 'default' })

const props = defineProps<{
  settings: Record<string, unknown>
}>()

const { confirm } = useModalContext<Record<string, unknown>>()
const { t } = useI18n()

const local = ref<Record<string, unknown>>({ ...props.settings })
const quotaLimit = ref(String(props.settings.requests_quota_limit ?? 0))
const quotaDays = ref(String(props.settings.requests_quota_days ?? 7))
const busy = ref(false)

async function saveGlobal(key: string, value: SettingRequestValue) {
  const prev = local.value[key]
  local.value = { ...local.value, [key]: value }
  busy.value = true
  const [error] = await catchError(updateSetting(key, value))
  busy.value = false
  if (error) {
    local.value = { ...local.value, [key]: prev }
    notify.error(describeRequestError(error, t('admin.requests.saveError')))
  } else {
    notify.success(t('admin.requests.saved'))
  }
}
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col rounded-xl border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header">
        <ModalTitle class="shrink-0 text-lg font-semibold">{{ t('admin.requests.generalTitle') }}</ModalTitle>
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">{{ t('admin.requests.generalDescription') }}</ModalDescription>
      </header>

      <div class="flixer-modal-form">
        <div class="flixer-modal-form-body gap-4">
          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <div class="divide-y divide-flixer-border/40">
              <AdminToggle :model-value="Boolean(local.requests_enabled)" :disabled="busy" :label="t('admin.requests.enabled')" :description="t('admin.requests.enabledHint')" @update:model-value="saveGlobal('requests_enabled', $event)" />
              <AdminToggle :model-value="local.requests_movies_enabled !== false" :disabled="busy" :label="t('admin.requests.requests_movies_enabled')" @update:model-value="saveGlobal('requests_movies_enabled', $event)" />
              <AdminToggle :model-value="local.requests_tv_enabled !== false" :disabled="busy" :label="t('admin.requests.requests_tv_enabled')" @update:model-value="saveGlobal('requests_tv_enabled', $event)" />
              <AdminToggle :model-value="local.requests_music_enabled !== false" :disabled="busy" :label="t('admin.requests.requests_music_enabled')" @update:model-value="saveGlobal('requests_music_enabled', $event)" />
              <AdminToggle :model-value="local.requests_books_enabled !== false" :disabled="busy" :label="t('admin.requests.requests_books_enabled')" @update:model-value="saveGlobal('requests_books_enabled', $event)" />
              <AdminToggle :model-value="local.requests_audiobooks_enabled !== false" :disabled="busy" :label="t('admin.requests.requests_audiobooks_enabled')" @update:model-value="saveGlobal('requests_audiobooks_enabled', $event)" />
            </div>
          </div>

          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <div class="divide-y divide-flixer-border/40">
              <AdminToggle :model-value="Boolean(local.requests_auto_approve)" :disabled="busy" :label="t('admin.requests.autoApprove')" @update:model-value="saveGlobal('requests_auto_approve', $event)" />
              <AdminToggle :model-value="local.requests_default_can_request !== false" :disabled="busy" :label="t('admin.requests.defaultCanRequest')" @update:model-value="saveGlobal('requests_default_can_request', $event)" />
              <AdminToggle :model-value="Boolean(local.requests_notify_admins)" :disabled="busy" :label="t('admin.requests.notifyAdmins')" @update:model-value="saveGlobal('requests_notify_admins', $event)" />
              <AdminToggle :model-value="Boolean(local.requests_notify_users)" :disabled="busy" :label="t('admin.requests.notifyUsers')" @update:model-value="saveGlobal('requests_notify_users', $event)" />
            </div>
          </div>

          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <h3 class="text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('admin.requests.quotaTitle') }}</h3>
            <div class="mt-3 grid gap-3 sm:grid-cols-2">
              <label class="flex flex-col gap-1.5 text-xs font-medium text-flixer-muted">
                {{ t('admin.requests.quotaLimit') }}
                <Input v-model="quotaLimit" type="number" min="0" class="h-10 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 font-mono text-sm text-flixer-text outline-none focus:border-flixer-accent/60" @change="saveGlobal('requests_quota_limit', Number(quotaLimit))" />
              </label>
              <label class="flex flex-col gap-1.5 text-xs font-medium text-flixer-muted">
                {{ t('admin.requests.quotaDays') }}
                <Input v-model="quotaDays" type="number" min="1" max="365" class="h-10 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 font-mono text-sm text-flixer-text outline-none focus:border-flixer-accent/60" @change="saveGlobal('requests_quota_days', Number(quotaDays))" />
              </label>
            </div>
            <p class="mt-2 text-xs text-flixer-muted">{{ t('admin.requests.quotaHint') }}</p>
          </div>
        </div>

        <div class="flixer-modal-actions flex justify-end">
          <UiButton type="button" variant="primary" size="lg" @click="confirm(local)">{{ t('common.close') }}</UiButton>
        </div>
      </div>
    </ModalContent>
  </ModalRoot>
</template>
