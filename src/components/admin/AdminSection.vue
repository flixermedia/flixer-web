<script setup lang="ts">
import AdminHelpButton from './AdminHelpButton.vue'

defineProps<{ title: string; description?: string; icon?: string; compact?: boolean; docId?: string }>()
</script>

<template>
  <section class="admin-card flex flex-col rounded-xl" :class="compact ? 'p-3.5' : 'p-5'">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex min-w-[200px] flex-1 items-start gap-2.5">
        <span
          v-if="icon"
          class="flex shrink-0 items-center justify-center rounded-lg bg-flixer-primary/15 text-flixer-accent ring-1 ring-flixer-accent/20"
          :class="compact ? 'size-7' : 'mt-0.5 size-8'"
        >
          <Icon :icon="icon" :class="compact ? 'size-3.5' : 'size-4'" aria-hidden="true" />
        </span>
        <div class="min-w-0">
          <h2 class="truncate font-semibold tracking-tight text-flixer-text" :class="compact ? 'text-sm leading-7' : 'text-[15px]'">{{ title }}</h2>
          <p v-if="description" class="mt-0.5 text-xs leading-5 text-flixer-muted">{{ description }}</p>
        </div>
      </div>
      <div class="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
        <slot name="actions" />
        <AdminHelpButton :doc-id="docId" :title="title" />
      </div>
    </div>
    <div class="flex-1" :class="compact ? 'mt-2.5' : 'mt-4'">
      <slot />
    </div>
  </section>
</template>
