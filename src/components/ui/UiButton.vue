<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { Button } from '@ui-sdk/vue/button'
import { computed } from 'vue'

export type UiButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'accent'
export type UiButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'icon-xs' | 'icon-sm' | 'icon-md' | 'icon-lg'

const props = withDefaults(
  defineProps<{
    variant?: UiButtonVariant
    size?: UiButtonSize
    pill?: boolean
    loading?: boolean
    block?: boolean
    disabled?: boolean
    type?: 'button' | 'submit' | 'reset'
    icon?: string
    trailingIcon?: string
  }>(),
  {
    variant: 'secondary',
    size: 'md',
    pill: false,
    loading: false,
    block: false,
    disabled: false,
    type: 'button',
  },
)

const variantClasses: Record<UiButtonVariant, string> = {
  primary: 'border-0 bg-flixer-primary text-white hover:brightness-110',
  accent: 'border-0 bg-flixer-accent text-flixer-background hover:brightness-110',
  secondary: 'border border-white/15 bg-white/10 text-white hover:bg-white/15',
  outline: 'border border-flixer-border bg-white/[0.04] text-flixer-text hover:border-white/30 hover:bg-white/10',
  ghost: 'border-0 bg-transparent text-flixer-muted hover:bg-white/10 hover:text-white',
  danger: 'border border-red-500/35 bg-red-500/15 text-red-200 hover:bg-red-500/25',
}

const sizeClasses: Record<UiButtonSize, string> = {
  xs: 'h-7 gap-1.5 px-2.5 text-xs',
  sm: 'h-8 gap-1.5 px-3 text-xs',
  md: 'h-9 gap-2 px-4 text-sm',
  lg: 'h-11 gap-2 px-5 text-sm',
  'icon-xs': 'size-7 p-0',
  'icon-sm': 'size-8 p-0',
  'icon-md': 'size-9 p-0',
  'icon-lg': 'size-10 p-0',
}

const buttonClass = computed(() => [
  'inline-flex shrink-0 items-center justify-center font-semibold transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent disabled:pointer-events-none disabled:opacity-50',
  props.pill ? 'rounded-full' : 'rounded',
  props.block ? 'w-full' : '',
  variantClasses[props.variant],
  sizeClasses[props.size],
])
</script>

<template>
  <Button :type="type" :disabled="disabled || loading" :class="buttonClass">
    <Icon v-if="loading" icon="lucide:loader-2" class="size-4 animate-spin" aria-hidden="true" />
    <Icon v-else-if="icon" :icon="icon" class="size-4 shrink-0" aria-hidden="true" />
    <slot />
    <Icon v-if="trailingIcon && !loading" :icon="trailingIcon" class="size-4 shrink-0" aria-hidden="true" />
  </Button>
</template>
