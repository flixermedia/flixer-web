<script setup lang="ts">
import { ColorPicker, ColorPickerInput, ColorPickerSwatch } from '@ui-sdk/vue/color-picker'
import { Field, FieldLabel } from '@ui-sdk/vue/field'

withDefaults(
  defineProps<{
    label?: string
    disabled?: boolean
    ariaLabel?: string
  }>(),
  {
    disabled: false,
  },
)

const model = defineModel<string>({ default: '#ffffff' })
</script>

<template>
  <Field class="flex min-w-0 flex-col gap-1.5">
    <FieldLabel v-if="label" class="text-xs font-semibold text-flixer-muted">{{ label }}</FieldLabel>
    <ColorPicker
      v-model="model"
      format="hex"
      :disabled="disabled"
      class="flex h-10 w-full flex-row items-center gap-2 rounded border border-flixer-border bg-flixer-surface/50 px-2.5"
    >
      <ColorPickerSwatch class="size-6 shrink-0 rounded border border-white/20" />
      <ColorPickerInput
        :aria-label="ariaLabel || label || 'Color hex'"
        class="h-full min-w-0 flex-1 border-0 bg-transparent px-0 font-mono text-xs text-flixer-text outline-none"
      />
    </ColorPicker>
  </Field>
</template>
