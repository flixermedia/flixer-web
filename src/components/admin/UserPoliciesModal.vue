<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { Button } from '@ui-sdk/vue/button'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { updateSetting } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'
import AdminToggle from './AdminToggle.vue'

defineOptions({ modalGroup: 'default' })

const props = defineProps<{
  registrationEnabled: boolean
  verificationEnabled: boolean
  smtpConfigured: boolean
  quickConnectEnabled: boolean
  restrictedDisplay: 'hidden' | 'locked'
  originalAccess: string
}>()

const { confirm } = useModalContext<boolean>()
const { t } = useI18n()

const registration = ref(props.registrationEnabled)
const verification = ref(props.verificationEnabled)
const quickConnect = ref(props.quickConnectEnabled)
const restricted = ref<'hidden' | 'locked'>(props.restrictedDisplay)
const original = ref(props.originalAccess)
const busy = ref(false)
const changed = ref(false)

async function setRegistration(enabled: boolean) {
  const previous = registration.value
  registration.value = enabled
  busy.value = true
  const [error] = await catchError(updateSetting('registration_enabled', enabled))
  busy.value = false
  if (error) {
    registration.value = previous
    notify.error(describeRequestError(error, t('admin.users.registrationError')))
  } else {
    changed.value = true
  }
}

async function setVerification(enabled: boolean) {
  const previous = verification.value
  verification.value = enabled
  busy.value = true
  const [error] = await catchError(updateSetting('email_verification_required', enabled))
  busy.value = false
  if (error) {
    verification.value = previous
    notify.error(describeRequestError(error, t('admin.users.verificationError')))
  } else {
    changed.value = true
  }
}

async function setQuickConnect(enabled: boolean) {
  const previous = quickConnect.value
  quickConnect.value = enabled
  busy.value = true
  const [error] = await catchError(updateSetting('quick_connect_enabled', enabled))
  busy.value = false
  if (error) {
    quickConnect.value = previous
    notify.error(describeRequestError(error, t('admin.users.quickConnectSaveError')))
  } else {
    changed.value = true
  }
}

async function setRestricted(mode: 'hidden' | 'locked') {
  const previous = restricted.value
  restricted.value = mode
  busy.value = true
  const [error] = await catchError(updateSetting('restricted_media_display', mode))
  busy.value = false
  if (error) {
    restricted.value = previous
    notify.error(describeRequestError(error, t('admin.access.displayError')))
  } else {
    changed.value = true
  }
}

async function setOriginal(value: string) {
  const previous = original.value
  original.value = value
  busy.value = true
  const [error] = await catchError(updateSetting('original_quality_access', value))
  busy.value = false
  if (error) {
    original.value = previous
    notify.error(describeRequestError(error, t('admin.users.originalAccessError')))
  } else {
    changed.value = true
  }
}
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col rounded-xl border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header">
        <ModalTitle class="shrink-0 text-lg font-semibold">{{ t('admin.users.policiesTitle') }}</ModalTitle>
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">{{ t('admin.users.policiesDescription') }}</ModalDescription>
      </header>

      <div class="flixer-modal-form mt-5">
        <div class="flixer-modal-form-body gap-4">
          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <h3 class="mb-2 text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('admin.users.signUpPolicy') }}</h3>
            <AdminToggle
              :model-value="registration"
              :disabled="busy"
              :label="t('admin.users.allowPublicRegistration')"
              :description="t('admin.users.publicRegistrationDescription')"
              @update:model-value="setRegistration"
            />
            <div class="mt-2 border-t border-flixer-border/40 pt-2" :class="{ 'pointer-events-none opacity-60': !smtpConfigured }">
              <AdminToggle
                :model-value="verification"
                :disabled="busy"
                :label="t('admin.users.requireEmailVerification')"
                :description="smtpConfigured ? t('admin.users.requireEmailVerificationDescription') : t('admin.users.emailVerificationOff')"
                @update:model-value="setVerification"
              />
            </div>
          </div>

          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <h3 class="mb-2 text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('admin.users.quickConnectTitle') }}</h3>
            <AdminToggle
              :model-value="quickConnect"
              :disabled="busy"
              :label="t('admin.users.quickConnectEnable')"
              :description="t('admin.users.quickConnectEnableDescription')"
              @update:model-value="setQuickConnect"
            />
          </div>

          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <h3 class="text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('admin.access.displayTitle') }}</h3>
            <p class="mt-1 text-xs text-flixer-muted">{{ t('admin.access.displayDescription') }}</p>
            <div class="mt-3 grid gap-2 sm:grid-cols-2">
              <Button
                v-for="mode in ['hidden', 'locked'] as const"
                :key="mode"
                type="button"
                class="flex items-start gap-3 rounded-lg border p-3 text-left transition focus-visible:outline-2 focus-visible:outline-flixer-accent"
                :class="restricted === mode ? 'border-flixer-accent/60 bg-flixer-primary/10' : 'border-flixer-border/70 hover:bg-white/5'"
                :aria-pressed="restricted === mode"
                @click="setRestricted(mode)"
              >
                <Icon :icon="mode === 'hidden' ? 'lucide:eye-off' : 'lucide:lock'" class="mt-0.5 size-4 shrink-0" :class="restricted === mode ? 'text-flixer-accent' : 'text-flixer-muted'" aria-hidden="true" />
                <span>
                  <span class="block text-sm font-semibold">{{ t(`admin.access.display.${mode}`) }}</span>
                  <span class="mt-0.5 block text-xs text-flixer-muted">{{ t(`admin.access.display.${mode}Description`) }}</span>
                </span>
              </Button>
            </div>
          </div>

          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <h3 class="text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ t('admin.users.originalAccess') }}</h3>
            <p class="mt-1 text-xs text-flixer-muted">{{ t('admin.users.originalAccessDescription') }}</p>
            <UiSelect
              :model-value="original"
              class="mt-3 w-full max-w-xs"
              :disabled="busy"
              :options="[
                { value: 'admins', label: t('admin.users.originalAccessAdmins') },
                { value: 'everyone', label: t('admin.users.originalAccessEveryone') },
                { value: 'nobody', label: t('admin.users.originalAccessNobody') },
              ]"
              @update:model-value="setOriginal"
            />
          </div>
        </div>

        <div class="flixer-modal-actions flex justify-end">
          <UiButton type="button" variant="primary" size="lg" @click="confirm(changed)">
            {{ t('common.close') }}
          </UiButton>
        </div>
      </div>
    </ModalContent>
  </ModalRoot>
</template>
