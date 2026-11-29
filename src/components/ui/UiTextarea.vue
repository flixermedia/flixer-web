<script setup lang="ts">
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/vue/field'
import { Textarea } from '@ui-sdk/vue/textarea'

defineOptions({ inheritAttrs: false })

defineProps<{
  label?: string
  hint?: string
}>()

const model = defineModel<string>({ default: '' })
</script>

<template>
  <Field class="flex min-w-0 flex-col gap-2" :class="$attrs.class">
    <FieldLabel v-if="label" class="text-xs font-semibold text-flixer-muted">{{ label }}</FieldLabel>
    <Textarea
      v-model="model"
      v-bind="{ ...$attrs, class: undefined }"
      class="min-h-24 w-full min-w-0 rounded border border-flixer-border bg-flixer-surface/50 px-3.5 py-2.5 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60"
    />
    <FieldDescription v-if="hint" class="text-xs text-flixer-muted">{{ hint }}</FieldDescription>
  </Field>
</template>
