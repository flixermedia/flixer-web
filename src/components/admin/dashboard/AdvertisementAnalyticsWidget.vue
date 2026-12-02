<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { getAnalyticsSnapshot } from '../../../api/analytics'
import AdminSection from '../AdminSection.vue'
import { useWidgetData } from './useWidgetData'

const { t } = useI18n()
const { data, failed } = useWidgetData(() => getAnalyticsSnapshot(), 300000)
const views = computed(() => data.value?.adViews.reduce((sum, ad) => sum + ad.views, 0) ?? 0)
const watched = computed(() => Math.round(data.value?.adViews.reduce((sum, ad) => sum + ad.watched_seconds, 0) ?? 0))
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.ad-analytics')" icon="lucide:megaphone" compact class="h-full">
    <template #actions>
      <router-link :to="{ path: '/admin', query: { tab: 'analytics', page: 'analyticsAdvertising' } }" class="text-xs font-semibold text-flixer-accent hover:underline">
        {{ t('analytics.openAdvertising') }}
      </router-link>
    </template>
    <p v-if="failed && !data" class="text-xs text-red-200">{{ t('admin.dashboard.loadError') }}</p>
    <dl v-else-if="data" class="grid grid-cols-2 gap-2.5 text-xs">
      <div class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 py-2.5">
        <dt class="text-[11px] font-medium text-flixer-muted">{{ t('analytics.advertising.views') }}</dt>
        <dd class="mt-1 font-mono text-xl font-semibold tabular-nums text-flixer-text">{{ views }}</dd>
      </div>
      <div class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 py-2.5">
        <dt class="text-[11px] font-medium text-flixer-muted">{{ t('analytics.advertising.seconds') }}</dt>
        <dd class="mt-1 font-mono text-xl font-semibold tabular-nums text-flixer-text">{{ watched }}</dd>
      </div>
    </dl>
    <p v-else class="text-xs text-flixer-muted">{{ t('common.loading') }}</p>
  </AdminSection>
</template>
