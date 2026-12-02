<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import type { AdminOverview } from '../../../api'
import { useActivityFormat } from '../../../composables/useActivityFormat'
import AdminSection from '../AdminSection.vue'

const ACTIVITY_PREVIEW = 3

const props = defineProps<{ overview: AdminOverview }>()
const { t } = useI18n()
const { relativeTime, activityTitle, activityVerb } = useActivityFormat()

const rows = computed(() => props.overview.activity.slice(0, ACTIVITY_PREVIEW).map((entry) => ({ user: entry.user, verb: activityVerb(entry), title: activityTitle(entry), time: relativeTime(entry.at) })))
</script>

<template>
  <AdminSection :title="t('admin.overview.recentActivityTitle')" :description="t('admin.overview.recentActivityDescription')" icon="lucide:activity" class="h-full">
    <template #actions>
      <RouterLink :to="{ name: 'admin-activity' }" class="text-xs font-semibold text-flixer-accent hover:underline focus-visible:outline-2 focus-visible:outline-flixer-accent">
        {{ t('admin.overview.viewAllActivity') }}
      </RouterLink>
    </template>

    <ul v-if="rows.length > 0" class="divide-y divide-flixer-border/40 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 text-xs">
      <li v-for="(row, i) in rows" :key="i" class="flex items-center justify-between gap-3 py-2.5">
        <div class="flex min-w-0 items-center gap-2.5">
          <span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-flixer-primary/20 text-[11px] font-semibold uppercase text-flixer-accent">
            {{ row.user.slice(0, 1) }}
          </span>
          <p class="min-w-0 truncate text-flixer-text">
            <span class="font-semibold">{{ row.user }}</span>
            <span class="text-flixer-muted"> {{ row.verb }} </span>
            <span class="font-medium">{{ row.title }}</span>
          </p>
        </div>
        <span class="shrink-0 text-[11px] text-flixer-muted">{{ row.time }}</span>
      </li>
    </ul>
    <p v-else class="rounded-lg border border-dashed border-flixer-border/70 p-4 text-center text-xs text-flixer-muted">{{ t('admin.overview.noActivity') }}</p>
  </AdminSection>
</template>
