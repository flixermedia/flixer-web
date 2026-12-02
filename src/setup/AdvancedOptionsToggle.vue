<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(
  defineProps<{
    label?: string
    hint?: string
    customizedCount?: number
    defaultOpen?: boolean
  }>(),
  {
    label: undefined,
    hint: undefined,
    customizedCount: 0,
    defaultOpen: false,
  },
)

const { t } = useI18n()
const open = ref(props.defaultOpen)
</script>

<template>
  <div class="rounded-lg border border-flixer-border/80 bg-flixer-background/40 transition-colors" :class="open ? 'border-flixer-accent/40 bg-flixer-background/60' : 'hover:border-flixer-border'">
    <button
      type="button"
      class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-flixer-accent"
      :aria-expanded="open"
      @click="open = !open"
    >
      <div class="flex items-center gap-2.5">
        <span class="flex size-7 shrink-0 items-center justify-center rounded-md bg-flixer-primary/15 text-flixer-accent">
          <Icon icon="lucide:sliders-horizontal" class="size-3.5" aria-hidden="true" />
        </span>
        <div>
          <span class="text-sm font-semibold text-flixer-text">{{ label || t('setup.advancedOptions') }}</span>
          <span v-if="hint" class="block text-xs text-flixer-muted">{{ hint }}</span>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <span
          v-if="customizedCount > 0"
          class="rounded-full bg-flixer-primary/20 px-2 py-0.5 text-[11px] font-semibold text-flixer-accent"
        >
          {{ t('setup.customizedCount', { count: customizedCount }) }}
        </span>
        <Icon
          icon="lucide:chevron-down"
          class="size-4 text-flixer-muted transition-transform duration-200"
          :class="{ 'rotate-180 text-flixer-accent': open }"
          aria-hidden="true"
        />
      </div>
    </button>

    <div v-show="open" class="border-t border-flixer-border/60 px-4 py-4">
      <div class="flex flex-col gap-4">
        <slot />
      </div>
    </div>
  </div>
</template>
