<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Checkbox, CheckboxIndicator } from '@ui-sdk/vue/checkbox'
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/vue/field'
import { Input } from '@ui-sdk/vue/input'
import { Textarea } from '@ui-sdk/vue/textarea'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getPluginSettings, updatePluginSettings, type PluginSettingsSchema } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import UiCheckbox from '../ui/UiCheckbox.vue'
import UiPasswordInput from '../ui/UiPasswordInput.vue'
import UiSelect from '../ui/UiSelect.vue'
import AdminSection from './AdminSection.vue'

const props = defineProps<{ pluginId: string; title: string; description?: string; closable?: boolean }>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const schema = ref<PluginSettingsSchema | null>(null)
const values = ref<Record<string, unknown>>({})
const arrayText = ref<Record<string, string>>({})
const loading = ref(true)
const saving = ref(false)
const error = ref('')

const inputClass = 'w-full h-11 rounded border border-flixer-border bg-flixer-surface/50 px-3.5 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60'
const quietButtonClass = 'rounded border border-flixer-border px-3 py-2 text-sm font-semibold transition hover:bg-white/5 disabled:opacity-60'

const isSecret = (property: { writeOnly?: boolean; 'x-flixer-secret'?: boolean }) => property.writeOnly === true || property['x-flixer-secret'] === true

function apply(result: Awaited<ReturnType<typeof getPluginSettings>>) {
  schema.value = result.schema
  values.value = { ...result.values }
  arrayText.value = {}
  for (const [name, property] of Object.entries(result.schema?.properties ?? {})) {
    if (!(name in values.value) && property.default !== undefined) values.value[name] = property.default
    if (property.type === 'array') {
      const value = values.value[name]
      arrayText.value[name] = Array.isArray(value) ? value.join(', ') : ''
    }
  }
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [requestError, result] = await catchError(getPluginSettings(props.pluginId))
    if (requestError) {
      error.value = describeRequestError(requestError)
    } else {
      apply(result)
    }
  } finally {
    loading.value = false
  }
}

async function save() {
  if (!schema.value) return
  const nextValues: Record<string, unknown> = {}
  const secrets: Record<string, string> = {}
  for (const [name, property] of Object.entries(schema.value.properties)) {
    const value = values.value[name]
    if (isSecret(property)) secrets[name] = typeof value === 'string' ? value : ''
    else if (property.type === 'array') {
      const items = (arrayText.value[name] ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
      nextValues[name] = property.items?.type === 'string' ? items : items.map(Number)
    } else if (property.type === 'integer' || property.type === 'number') nextValues[name] = value === '' ? undefined : Number(value)
    else nextValues[name] = value
  }

  saving.value = true
  try {
    const [error, result] = await catchError(updatePluginSettings(props.pluginId, { values: nextValues, secrets }))
    if (error) {
      notify.error(describeRequestError(error))
    } else {
      apply(result)
      notify.success(t('admin.plugins.settingsSaved'))
    }
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <AdminSection :title="title" :description="description">
    <p v-if="error" role="alert" class="text-sm text-red-300">{{ error }}</p>
    <p v-else-if="loading" class="text-sm text-flixer-muted">{{ t('common.loading') }}</p>
    <form v-else-if="schema" class="grid gap-4 md:grid-cols-2" @submit.prevent="save">
      <Field v-for="(property, name) in schema.properties" :key="name" class="grid content-start gap-1 text-sm">
        <FieldLabel class="text-sm font-normal text-flixer-text">{{ property.title || name }}</FieldLabel>
        <FieldDescription v-if="property.description" class="text-xs text-flixer-muted">{{ property.description }}</FieldDescription>
        <UiSelect
          v-if="property.enum"
          :model-value="values[name] == null ? '' : String(values[name])"
          :options="property.enum.map((option) => ({ value: String(option), label: String(option) }))"
          :aria-label="property.title || name"
          @update:model-value="values[name] = property.enum.find((option) => String(option) === $event) ?? $event"
        />
        <Checkbox v-else-if="property.type === 'boolean' && !isSecret(property)" :checked="!!values[name]" class="size-4 rounded-sm data-checked:border-flixer-accent data-checked:bg-flixer-accent" @update:checked="values[name] = $event === true">
          <CheckboxIndicator />
        </Checkbox>
        <UiCheckbox v-else-if="property.type === 'boolean'" :model-value="!!values[name]" :aria-label="property.title || name" @update:model-value="values[name] = $event" />
        <Textarea v-else-if="property.type === 'array' && !isSecret(property)" v-model="arrayText[name]" :class="inputClass" class="min-h-0 resize-y text-flixer-text" rows="2" :placeholder="t('admin.plugins.listPlaceholder')" />
        <Textarea v-else-if="property.type === 'array'" v-model="arrayText[name]" :class="inputClass" class="min-h-0 resize-y text-flixer-text" rows="2" :placeholder="t('admin.plugins.listPlaceholder')" />
        <Input v-else-if="property.type === 'string' && !isSecret(property)" v-model="values[name] as string" :class="inputClass" class="h-auto text-flixer-text" :type="property.format === 'uri' ? 'url' : 'text'" autocomplete="off" />
        <Input v-else-if="!isSecret(property) && property.type !== 'integer' && property.type !== 'number'" v-model="values[name] as string" :class="inputClass" class="h-auto text-flixer-text" :type="property.format === 'uri' ? 'url' : 'text'" autocomplete="off" />
        <UiPasswordInput v-else-if="isSecret(property)" :model-value="typeof values[name] === 'string' ? (values[name] as string) : ''" auto-complete="new-password" :aria-label="property.title || name" @update:model-value="values[name] = $event" />
        <Input v-else :model-value="values[name] === null || values[name] === undefined ? '' : String(values[name])" :class="inputClass" class="h-auto text-flixer-text" type="number" autocomplete="off" @update:model-value="values[name] = $event === '' ? undefined : Number($event)" />
      </Field>
      <div class="flex items-center gap-2 md:col-span-2">
        <UiButton type="submit" variant="primary" size="md" :disabled="saving">{{ saving ? t('admin.plugins.savingSettings') : t('admin.plugins.saveSettings') }}</UiButton>
        <Button v-if="closable" :class="quietButtonClass" class="h-auto bg-transparent text-flixer-text" type="button" @click="emit('close')">{{ t('common.cancel') }}</Button>
      </div>
    </form>
  </AdminSection>
</template>
