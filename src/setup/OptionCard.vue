<script setup lang="ts">
defineProps<{
  modelValue: boolean
  title: string
  description?: string
  icon?: string
  badge?: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()
</script>

<template>
  <div
    class="rounded-lg border p-4 transition-all"
    :class="[
      modelValue
        ? 'border-flixer-accent/50 bg-flixer-primary/10 shadow-sm shadow-flixer-primary/10'
        : 'border-flixer-border/80 bg-flixer-surface/50 hover:border-flixer-border',
      disabled ? 'opacity-60' : '',
    ]"
  >
    <div class="flex items-start justify-between gap-4">
      <div class="flex items-start gap-3">
        <span
          v-if="icon"
          class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors"
          :class="modelValue ? 'bg-flixer-primary/25 text-flixer-accent' : 'bg-flixer-border/40 text-flixer-muted'"
        >
          <Icon :icon="icon" class="size-4" aria-hidden="true" />
        </span>
        <div>
          <div class="flex items-center gap-2">
            <span class="text-sm font-semibold text-flixer-text">{{ title }}</span>
            <span v-if="badge" class="rounded-full border border-flixer-border bg-flixer-background/60 px-2 py-0.5 text-[10px] font-semibold text-flixer-muted">
              {{ badge }}
            </span>
          </div>
          <p v-if="description" class="mt-0.5 text-xs leading-5 text-flixer-muted">{{ description }}</p>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        :aria-checked="modelValue"
        :aria-label="title"
        :disabled="disabled"
        class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent disabled:cursor-not-allowed"
        :class="modelValue ? 'border-flixer-accent/60 bg-flixer-primary' : 'border-flixer-border bg-flixer-background/80'"
        @click="!disabled && emit('update:modelValue', !modelValue)"
      >
        <span
          class="inline-block size-4 rounded-full bg-white shadow transition-transform"
          :class="modelValue ? 'translate-x-5.5' : 'translate-x-1'"
        />
      </button>
    </div>

    <div v-if="$slots.default && modelValue" class="mt-4 border-t border-flixer-border/50 pt-4 empty:hidden">
      <slot />
    </div>
  </div>
</template>
