<script setup lang="ts">
import { Checkbox, CheckboxIndicator } from '@ui-sdk/vue/checkbox'

defineProps<{
  label?: string
  description?: string
  disabled?: boolean
  ariaLabel?: string
}>()

const model = defineModel<boolean>({ default: false })
</script>

<template>
  <label
    class="inline-flex items-start gap-2.5"
    :class="disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'"
  >
    <Checkbox
      :checked="model"
      :disabled="disabled"
      :aria-label="ariaLabel || label"
      class="mt-0.5 size-4 shrink-0 rounded-sm border border-white/30 bg-white/5 transition data-checked:border-flixer-accent data-checked:bg-flixer-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent"
      @update:checked="model = $event === true"
    >
      <CheckboxIndicator />
    </Checkbox>
    <span v-if="label || description" class="min-w-0">
      <span v-if="label" class="block text-sm font-medium text-flixer-text">{{ label }}</span>
      <span v-if="description" class="block text-xs text-flixer-muted">{{ description }}</span>
    </span>
  </label>
</template>
