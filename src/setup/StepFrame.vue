<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{
  title: string
  description?: string
  optional?: boolean
}>()

const { t } = useI18n()
</script>

<template>
  <div class="flex flex-col gap-6">
    <header>
      <div class="flex flex-wrap items-center gap-2.5">
        <h2 class="text-2xl font-semibold tracking-tight text-flixer-text sm:text-3xl">{{ title }}</h2>
        <span
          v-if="optional"
          class="rounded-full border border-flixer-accent/30 bg-flixer-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-flixer-accent"
        >
          {{ t('setup.optional') }}
        </span>
      </div>
      <p v-if="description" class="mt-2 text-sm leading-6 text-flixer-muted">{{ description }}</p>
    </header>
    <slot />
  </div>
</template>
