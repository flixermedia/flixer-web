<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@ui-sdk/vue/button'
import { AVATAR_TYPES, MAX_AVATAR_BYTES, removeAvatar, uploadAvatar } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError, useProfile } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UserAvatar from '../ui/UserAvatar.vue'
import UiFileTrigger from '../ui/UiFileTrigger.vue'

const { profile, setProfile } = useProfile()
const { t } = useI18n()
const isBusy = ref(false)

async function handleFile(files: File[]) {
  const file = files[0]
  if (!file) {
    return
  }
  if (!AVATAR_TYPES.includes(file.type)) {
    notify.error(t('settings.avatar.invalidType'))
    return
  }
  if (file.size > MAX_AVATAR_BYTES) {
    notify.error(t('settings.avatar.tooLarge'))
    return
  }

  isBusy.value = true
  try {
    const [error, profile] = await catchError(uploadAvatar(file))
    if (error) {
      console.error('[settings] avatar upload failed', error)
      notify.error(describeRequestError(error, t('settings.avatar.uploadFailed')))
    } else {
      setProfile(profile)
      notify.success(t('settings.avatar.updated'))
    }
  } finally {
    isBusy.value = false
  }
}

async function handleRemove() {
  isBusy.value = true
  try {
    const [error, profile] = await catchError(removeAvatar())
    if (error) {
      console.error('[settings] avatar removal failed', error)
      notify.error(describeRequestError(error, t('settings.avatar.removeFailed')))
    } else {
      setProfile(profile)
      notify.success(t('settings.avatar.removed'))
    }
  } finally {
    isBusy.value = false
  }
}
</script>

<template>
  <div class="flex items-center gap-5">
    <div class="shrink-0">
      <UiFileTrigger accept="image/png,image/jpeg,image/webp,image/gif" :disabled="isBusy" unstyled @change="handleFile">
        <span class="group relative block size-20 shrink-0 overflow-hidden rounded-lg text-3xl" :aria-label="t('settings.avatar.changeLabel')">
          <UserAvatar :avatar-url="profile?.avatarUrl" :name="profile?.displayName" />
          <span class="absolute inset-0 grid place-items-center bg-black/55 text-xs font-semibold text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">{{ isBusy ? t('settings.avatar.working') : t('settings.avatar.change') }}</span>
        </span>
      </UiFileTrigger>
    </div>

    <div class="flex flex-col gap-2">
      <div class="flex flex-wrap gap-2">
        <UiFileTrigger
          accept="image/png,image/jpeg,image/webp,image/gif"
          :disabled="isBusy"
          :label="profile?.avatarUrl ? t('settings.avatar.changePicture') : t('settings.avatar.uploadPicture')"
          @change="handleFile"
        />
        <Button v-if="profile?.avatarUrl" type="button" :data-agent-confirm="t('settings.avatar.remove')" class="flex h-10 items-center justify-center rounded border-0 bg-transparent px-4 text-sm font-semibold text-rose-200 transition hover:bg-rose-400/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300 disabled:cursor-wait disabled:opacity-60" :disabled="isBusy" @click="handleRemove">{{ t('settings.avatar.remove') }}</Button>
      </div>
      <p class="text-xs text-flixer-muted">{{ t('settings.avatar.fileRequirements') }}</p>
    </div>
  </div>
</template>
