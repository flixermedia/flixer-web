<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/vue/field'
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from '@ui-sdk/vue/number-input'

defineOptions({ inheritAttrs: false })

withDefaults(
  defineProps<{
    label?: string
    hint?: string
    min?: number
    max?: number
    step?: number
    disabled?: boolean
    showSteppers?: boolean
    ariaLabel?: string
  }>(),
  {
    disabled: false,
    showSteppers: true,
  },
)

const model = defineModel<number | null>({ default: null })
</script>

<template>
  <Field class="flex min-w-0 flex-col gap-1.5" :class="$attrs.class">
    <FieldLabel v-if="label" class="text-xs font-semibold text-flixer-muted">{{ label }}</FieldLabel>
    <NumberInput
      v-model="model"
      :min="min"
      :max="max"
      :step="step"
      :disabled="disabled"
      class="w-full min-w-0"
    >
      <NumberInputGroup class="flex h-10 w-full items-center overflow-hidden rounded border border-flixer-border bg-flixer-surface/50 focus-within:border-flixer-accent/60">
        <NumberInputControl
          v-bind="{ ...$attrs, class: undefined }"
          :aria-label="ariaLabel || label"
          class="h-full min-w-0 flex-1 border-0 bg-transparent px-3 text-sm text-flixer-text outline-none disabled:opacity-60"
        />
        <template v-if="showSteppers">
          <NumberInputDecrement
            aria-label="Decrease"
            class="grid h-full w-8 shrink-0 place-items-center border-l border-flixer-border text-flixer-muted transition hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <Icon icon="lucide:minus" class="size-3.5" aria-hidden="true" />
          </NumberInputDecrement>
          <NumberInputIncrement
            aria-label="Increase"
            class="grid h-full w-8 shrink-0 place-items-center border-l border-flixer-border text-flixer-muted transition hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <Icon icon="lucide:plus" class="size-3.5" aria-hidden="true" />
          </NumberInputIncrement>
        </template>
      </NumberInputGroup>
    </NumberInput>
    <FieldDescription v-if="hint" class="text-xs text-flixer-muted">{{ hint }}</FieldDescription>
  </Field>
</template>
