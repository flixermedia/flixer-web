<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { setOidcResourceScopes, type OidcClient } from '../../api/oidc'
import { confirmAction } from '../../composables/confirm'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import UiCheckbox from '../ui/UiCheckbox.vue'

defineOptions({ modalGroup: 'default' })

const props = defineProps<{
  client: OidcClient
  resourceScopes: readonly string[]
}>()

const { confirm } = useModalContext<string[]>()
const { t } = useI18n()

const scopes = ref<string[]>([...props.client.resourceScopes])
const saving = ref(false)

async function toggleScope(scope: string, enabled: boolean) {
  if (saving.value) return
  if (!enabled && !(await confirmAction(t('oidc.admin.disableScopeConfirm', { name: props.client.name }), { danger: true }))) {
    return
  }
  saving.value = true
  const next = enabled ? [...scopes.value, scope] : scopes.value.filter((value) => value !== scope)
  const [failure] = await catchError(setOidcResourceScopes(props.client.id, next))
  saving.value = false
  if (failure) {
    notify.error(describeRequestError(failure, t('oidc.admin.scopeError')))
    return
  }
  scopes.value = next
  notify.success(t('oidc.admin.scopeSaved'))
}
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col rounded-xl border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header">
        <ModalTitle class="shrink-0 text-lg font-semibold">{{ props.client.name }} · {{ t('oidc.admin.resourcePermissions') }}</ModalTitle>
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">{{ t('oidc.admin.resourcePermissionsHint') }}</ModalDescription>
      </header>

      <div class="flixer-modal-form mt-5">
        <div class="flixer-modal-form-body gap-2.5">
          <div class="grid gap-2 sm:grid-cols-2">
            <div
              v-for="scope in props.resourceScopes"
              :key="scope"
              class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 px-3 py-2.5"
            >
              <UiCheckbox
                :model-value="scopes.includes(scope)"
                :label="t(`oidc.scopes.${scope}`)"
                :disabled="saving"
                @update:model-value="toggleScope(scope, $event)"
              />
            </div>
          </div>
        </div>
        <div class="flixer-modal-actions flex justify-end">
          <UiButton type="button" variant="primary" size="lg" @click="confirm(scopes)">{{ t('common.close') }}</UiButton>
        </div>
      </div>
    </ModalContent>
  </ModalRoot>
</template>
