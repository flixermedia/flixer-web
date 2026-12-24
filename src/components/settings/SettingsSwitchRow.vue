<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    title: string
    description?: string
    icon?: string
    disabled?: boolean
    saved?: boolean
  }>(),
  { disabled: false, saved: false },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const { t } = useI18n()

function toggle() {
  if (props.disabled) return
  emit('update:modelValue', !props.modelValue)
}
</script>

<template>
  <div
    class="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-white/[0.02]"
    :class="{ 'opacity-60': disabled }"
  >
    <div class="flex min-w-0 items-start gap-3.5">
      <span v-if="icon"
        class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-flixer-border/60 bg-flixer-background/60 text-flixer-accent">
        <Icon :icon="icon" class="size-4" aria-hidden="true" />
      </span>
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-sm font-medium text-white">{{ title }}</span>
          <span v-if="saved" class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
            <Icon icon="lucide:check" class="size-3" aria-hidden="true" />{{ t('settings.savedBadge') }}
          </span>
        </div>
        <p v-if="description" class="mt-0.5 text-xs leading-relaxed text-flixer-muted">{{ description }}</p>
      </div>
    </div>

    <button
      type="button"
      role="switch"
      :aria-checked="modelValue"
      :aria-label="title"
      :disabled="disabled"
      class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent disabled:cursor-not-allowed"
      :class="modelValue ? 'border-flixer-accent/60 bg-flixer-primary' : 'border-flixer-border bg-flixer-background/90'"
      @click="toggle"
    >
      <span
        class="pointer-events-none inline-block size-4 rounded-full bg-white shadow-sm transition-transform duration-150"
        :class="modelValue ? 'translate-x-6' : 'translate-x-1'"
      />
    </button>
  </div>
</template>
