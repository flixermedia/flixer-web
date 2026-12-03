<script setup lang="ts">
import { Icon } from '@iconify/vue'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/vue/select'
import { computed } from 'vue'
import type { UiSelectOption } from './UiSelect.vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    options: Array<UiSelectOption | string>
    type?: 'text' | 'number'
    min?: number | string
    max?: number | string
    step?: number | string
    placeholder?: string
    disabled?: boolean
    ariaLabel?: string
    selectAriaLabel?: string
    selectWidthClass?: string
  }>(),
  {
    type: 'text',
    disabled: false,
    selectWidthClass: 'w-20',
  },
)

const model = defineModel<string | number>({ default: '' })
const selectModel = defineModel<string>('selectValue', { default: '' })

const normalizedOptions = computed<UiSelectOption[]>(() =>
  props.options.map((opt) => (typeof opt === 'string' ? { value: opt, label: opt } : opt)),
)

function onInput(event: Event) {
  const raw = (event.target as HTMLInputElement).value
  if (props.type === 'number') {
    model.value = raw === '' ? 0 : Number(raw)
  } else {
    model.value = raw
  }
}
</script>

<template>
  <div
    class="flex h-11 w-full items-stretch overflow-hidden rounded-lg border border-flixer-border bg-flixer-background transition focus-within:border-flixer-accent focus-within:ring-1 focus-within:ring-flixer-accent"
    :class="[disabled && 'opacity-50 pointer-events-none', $attrs.class]"
  >
    <input
      :value="model"
      :type="type"
      :min="min"
      :max="max"
      :step="step"
      :placeholder="placeholder"
      :disabled="disabled"
      :aria-label="ariaLabel"
      class="min-w-0 flex-1 border-0 bg-transparent px-3 text-sm text-flixer-text placeholder:text-flixer-muted focus:outline-none"
      @input="onInput"
    />
    <div class="h-full border-l border-flixer-border bg-flixer-surface/50 shrink-0" :class="selectWidthClass">
      <Select v-model:value="selectModel" :disabled="disabled" virtual-focus>
        <SelectTrigger
          :aria-label="selectAriaLabel || 'Unit'"
          class="relative inline-flex h-full !w-full !min-w-0 items-center justify-center whitespace-nowrap border-0 bg-transparent !pl-2 !pr-6 text-sm font-medium text-flixer-text shadow-none transition hover:bg-flixer-surface focus-visible:outline-none"
        >
          <SelectValue class="shrink-0 text-center" />
          <Icon icon="lucide:chevron-down" class="pointer-events-none absolute right-2 size-3.5 shrink-0 text-flixer-muted" aria-hidden="true" />
        </SelectTrigger>
        <SelectContent
          class="z-50 max-h-60 min-w-[var(--anchor-width)] overflow-auto rounded border border-flixer-border bg-flixer-background p-1 text-flixer-text shadow-xl"
        >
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
  </div>
</template>
