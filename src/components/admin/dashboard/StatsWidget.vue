<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminOverview } from '../../../api'

const props = defineProps<{ overview: AdminOverview }>()
const { t, locale } = useI18n()

const cards = computed(() => {
  const counts = props.overview.counts
  return [
    { label: t('admin.overview.movies'), value: counts.movies, icon: 'lucide:film', tone: 'bg-flixer-primary/15 text-flixer-accent ring-flixer-accent/20' },
    { label: t('admin.overview.series'), value: counts.series, icon: 'lucide:tv', tone: 'bg-sky-500/15 text-sky-300 ring-sky-400/20' },
    { label: t('admin.overview.episodes'), value: counts.episodes, icon: 'lucide:clapperboard', tone: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/20' },
    { label: t('admin.overview.tracks'), value: counts.tracks, icon: 'lucide:music', tone: 'bg-amber-500/15 text-amber-300 ring-amber-400/20' },
    { label: t('admin.overview.users'), value: counts.users, icon: 'lucide:users', tone: 'bg-pink-500/15 text-pink-300 ring-pink-400/20' },
  ]
})
</script>

<template>
  <div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
    <div
      v-for="card in cards"
      :key="card.label"
      class="admin-card admin-stat flex flex-col justify-between rounded-xl px-4 py-3.5 transition-all hover:border-flixer-accent/40"
    >
      <div class="flex items-center justify-between gap-2">
        <p class="truncate text-xs font-semibold uppercase tracking-wider text-flixer-muted">{{ card.label }}</p>
        <span class="flex size-7 shrink-0 items-center justify-center rounded-lg ring-1" :class="card.tone">
          <Icon :icon="card.icon" class="size-3.5" aria-hidden="true" />
        </span>
      </div>
      <p class="mt-2.5 bg-linear-to-br from-white to-flixer-accent bg-clip-text text-2xl font-semibold tabular-nums text-transparent sm:text-3xl">
        {{ card.value.toLocaleString(locale) }}
      </p>
    </div>
  </div>
</template>
