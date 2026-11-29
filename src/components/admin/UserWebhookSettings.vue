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
import UiSelect from '../ui/UiSelect.vue'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'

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
  <AdminSection :title="t('webhooks.adminTitle')" :description="t('webhooks.adminDescription')">
    <p v-if="loading" role="status" class="text-sm text-flixer-muted">{{ t('common.loading') }}</p>
    <div v-else-if="loadFailed" role="alert" class="space-y-2 text-sm"><p>{{ t('webhooks.loadError') }}</p><Button type="button" class="text-flixer-accent underline" @click="load">{{ t('webhooks.retry') }}</Button></div>
    <form v-else class="space-y-5" @submit.prevent="save">
      <AdminToggle v-model="config.enabled" :label="t('webhooks.enable')" :description="t('webhooks.enableDescription')" />
      <Field class="max-w-sm gap-2">
        <FieldLabel class="text-sm font-medium text-flixer-text">{{ t('webhooks.audience') }}</FieldLabel>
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
        <FieldLabel class="text-sm font-medium text-flixer-text">{{ t('webhooks.allowedUrls') }}</FieldLabel>
        <Textarea v-model="urls" rows="5" spellcheck="false" class="min-h-0 w-full resize-y rounded border border-flixer-border bg-flixer-background p-3 font-mono text-xs text-flixer-text" />
      </Field>
      <p class="text-sm text-flixer-muted">{{ t('webhooks.rulesHint') }}</p>
      <p class="text-sm text-flixer-muted">{{ t('webhooks.allowlistWarning') }}</p>
      <Button type="submit" :data-agent-confirm="`${t('webhooks.saveSettings')} — ${t('webhooks.allowlistWarning')}`" class="h-auto rounded border-0 bg-flixer-primary px-4 py-2 text-sm font-semibold text-white hover:bg-flixer-primary disabled:opacity-50" :disabled="saving">{{ t('webhooks.saveSettings') }}</Button>
    </form>
  </AdminSection>
</template>
