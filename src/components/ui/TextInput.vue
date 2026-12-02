<script setup lang="ts">
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/vue/field'
import { Input } from '@ui-sdk/vue/input'
import { ref, watch } from 'vue'

defineOptions({ inheritAttrs: false })

defineProps<{
  label?: string
  hint?: string
  error?: string
}>()

const [model, modifiers] = defineModel<string, 'trim'>({
  default: '',
  set: (value) => (modifiers.trim ? value.trim() : value),
})
const draft = ref(model.value)
watch(draft, (value) => { model.value = value }, { flush: 'sync' })
watch(model, (value) => {
  if (draft.value !== value && (!modifiers.trim || draft.value.trim() !== value)) draft.value = value
})
</script>

<template>
  <Field class="flex min-w-0 flex-col gap-2" :class="$attrs.class">
    <FieldLabel v-if="label" class="text-xs font-semibold text-flixer-muted">{{ label }}</FieldLabel>
    <Input v-model="draft" v-bind="{ ...$attrs, class: undefined }" class="h-11 w-full min-w-0 rounded border bg-flixer-surface/50 px-3.5 text-base text-flixer-text outline-none placeholder:text-flixer-muted/70 disabled:opacity-60 sm:text-sm" :class="error ? 'border-rose-500/70 focus:border-rose-400' : 'border-flixer-border focus:border-flixer-accent/60'" @blur="modifiers.trim && (draft = model)" />
    <FieldDescription v-if="error || hint" class="text-xs" :class="error ? 'text-rose-400' : 'text-flixer-muted'">{{ error || hint }}</FieldDescription>
  </Field>
</template>
