<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Field, FieldLabel } from '@ui-sdk/vue/field'
import { Textarea } from '@ui-sdk/vue/textarea'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getWebhookConfig, saveWebhookConfig, type WebhookConfig } from '../../api/userWebhooks'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'
import StatusPill from './StatusPill.vue'

const { t } = useI18n()
const config = ref<WebhookConfig>({ enabled: false, audience: 'admins', allowedUrls: [] })
const urls = ref('')
const loading = ref(true)
const loadFailed = ref(false)
const saving = ref(false)

async function load() {
  loading.value = true
  const [error, result] = await catchError(getWebhookConfig())
  loadFailed.value = Boolean(error)
  if (error) notify.error(describeRequestError(error, t('webhooks.loadError')))
  else { config.value = result; urls.value = result.allowedUrls.join('\n') }
  loading.value = false
}
onMounted(load)

async function save() {
  saving.value = true
  const [error, result] = await catchError(saveWebhookConfig({ ...config.value, allowedUrls: urls.value.split('\n').map((url) => url.trim()).filter(Boolean) }))
  saving.value = false
  if (error) notify.error(describeRequestError(error, t('webhooks.saveError')))
  else { config.value = result; urls.value = result.allowedUrls.join('\n'); notify.success(t('webhooks.saved')) }
}
</script>

<template>
  <AdminSection :title="t('webhooks.adminTitle')" :description="t('webhooks.adminDescription')" icon="lucide:webhook">
    <template #actions>
      <StatusPill v-if="!loading && !loadFailed" :tone="config.enabled ? 'good' : 'neutral'">
        {{ config.enabled ? t('common.enabled') : t('common.disabled') }}
      </StatusPill>
    </template>

    <p v-if="loading" role="status" class="text-sm text-flixer-muted">{{ t('common.loading') }}</p>
    <div v-else-if="loadFailed" role="alert" class="space-y-2 rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200"><p>{{ t('webhooks.loadError') }}</p><UiButton type="button" variant="secondary" size="xs" @click="load">{{ t('webhooks.retry') }}</UiButton></div>
    <form v-else class="space-y-4" @submit.prevent="save">
      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
        <AdminToggle v-model="config.enabled" :label="t('webhooks.enable')" :description="t('webhooks.enableDescription')" />
      </div>
      <div class="space-y-4 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
        <Field class="max-w-sm gap-2">
          <FieldLabel class="text-xs font-medium text-flixer-muted">{{ t('webhooks.audience') }}</FieldLabel>
          <UiSelect
            v-model="config.audience"
            :options="[
              { value: 'admins', label: t('webhooks.adminsOnly') },
              { value: 'everyone', label: t('webhooks.everyone') },
            ]"
            :aria-label="t('webhooks.audience')"
          />
        </Field>
        <Field class="gap-2">
          <FieldLabel class="text-xs font-medium text-flixer-muted">{{ t('webhooks.allowedUrls') }}</FieldLabel>
          <Textarea v-model="urls" rows="5" spellcheck="false" class="min-h-0 w-full resize-y rounded-lg border border-flixer-border/80 bg-flixer-surface/60 p-3 font-mono text-xs text-flixer-text outline-none focus:border-flixer-accent/60" />
        </Field>
        <p class="text-xs text-flixer-muted">{{ t('webhooks.rulesHint') }}</p>
        <p class="text-xs text-flixer-muted">{{ t('webhooks.allowlistWarning') }}</p>
        <div class="flex justify-end border-t border-flixer-border/40 pt-3">
          <UiButton type="submit" variant="primary" size="sm" :data-agent-confirm="`${t('webhooks.saveSettings')} — ${t('webhooks.allowlistWarning')}`" :disabled="saving">{{ t('webhooks.saveSettings') }}</UiButton>
        </div>
      </div>
    </form>
  </AdminSection>
</template>
