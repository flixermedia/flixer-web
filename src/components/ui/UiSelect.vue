<script setup lang="ts">
import { Icon } from '@iconify/vue'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/vue/select'
import { computed } from 'vue'

defineOptions({ inheritAttrs: false })

export interface UiSelectOption {
  value: string
  label: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    options: Array<UiSelectOption | string>
    label?: string
    placeholder?: string
    size?: 'sm' | 'md'
    disabled?: boolean
    ariaLabel?: string
  }>(),
  {
    size: 'md',
    disabled: false,
  },
)

const model = defineModel<string>({ default: '' })

const normalizedOptions = computed<UiSelectOption[]>(() =>
  props.options.map((opt) => (typeof opt === 'string' ? { value: opt, label: opt } : opt)),
)
</script>

<template>
  <div :class="[!/\bw-/.test(String($attrs.class ?? '')) && 'w-full', $attrs.class]">
    <Select v-model:value="model" :disabled="disabled" virtual-focus>
      <SelectLabel v-if="label" class="mb-1.5 block text-xs font-medium text-flixer-muted">{{ label }}</SelectLabel>
      <SelectTrigger
        v-bind="{ ...$attrs, class: undefined }"
        :aria-label="ariaLabel || label"
        class="inline-flex w-full min-w-0 items-center justify-between gap-2 rounded border border-flixer-border bg-flixer-surface/50 text-flixer-text shadow-none transition focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-50"
        :class="size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-11 px-3.5 text-sm'"
      >
      <SelectValue :placeholder="placeholder" />
      <Icon icon="lucide:chevron-down" class="size-4 shrink-0 text-flixer-muted" aria-hidden="true" />
    </SelectTrigger>
    <SelectContent class="z-50 max-h-60 min-w-[var(--anchor-width)] overflow-auto rounded border border-flixer-border bg-flixer-background p-1 text-flixer-text shadow-xl">
      <SelectItem
        v-for="opt in normalizedOptions"
        :key="opt.value"
        :value="opt.value"
        :disabled="opt.disabled"
        class="flex cursor-default items-center justify-between gap-3 rounded px-2.5 py-1.5 text-sm outline-none data-disabled:opacity-40 data-highlighted:bg-white/10 data-selected:bg-white/10"
      >
        {{ opt.label }}
        <SelectItemIndicator>
          <Icon icon="lucide:check" class="size-4 text-flixer-accent" aria-hidden="true" />
        </SelectItemIndicator>
      </SelectItem>
    </SelectContent>
  </Select>
  </div>
</template>
