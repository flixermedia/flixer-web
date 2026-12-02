<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getAiAdminStatus, getMediaSearchAdminStatus, rebuildMediaSearchIndex } from '../../../api'
import { notify } from '../../../composables/notify'
import { describeRequestError } from '../../../composables/useProfile'
import { catchError } from '../../../utils/catchError'
import AdminSection from '../AdminSection.vue'
import { useWidgetData } from './useWidgetData'

const { t } = useI18n()
const rebuilding = ref(false)

const { data, failed, refresh } = useWidgetData(
  async () => {
    const [search, ai] = await Promise.all([
      getMediaSearchAdminStatus().catch(() => null),
      getAiAdminStatus().catch(() => null),
    ])
    if (!search && !ai) throw new Error('Unavailable')
    return { search, ai }
  },
  45_000,
)

async function rebuild() {
  if (rebuilding.value) return
  rebuilding.value = true
  const [error] = await catchError(rebuildMediaSearchIndex())
  rebuilding.value = false
  if (error) {
    notify.error(describeRequestError(error, t('errors.generic')))
    return
  }
  notify.success(t('admin.dashboard.searchRebuildQueued'))
  void refresh()
}
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.search-ai')" icon="lucide:sparkles" compact class="h-full">
    <p v-if="failed && !data" class="text-xs text-red-200">{{ t('admin.dashboard.loadError') }}</p>
    <template v-else-if="data">
      <div class="grid gap-2 text-xs">
        <div class="flex items-center justify-between gap-2 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 py-2">
          <div class="min-w-0">
            <p class="font-semibold text-flixer-text">{{ t('admin.pages.search') }}</p>
            <p class="truncate text-flixer-muted">
              <template v-if="data.search?.connected">
                {{ t('admin.dashboard.indexedDocs', { count: data.search.documentCount ?? 0 }) }}
              </template>
              <template v-else>
                {{ data.search?.enabled ? t('admin.dashboard.disconnected') : t('admin.dashboard.disabled') }}
              </template>
            </p>
          </div>
          <Button
            v-if="data.search?.enabled"
            type="button"
            class="shrink-0 rounded-md border border-flixer-border/80 bg-flixer-surface/80 px-2.5 py-1 text-[11px] font-semibold text-flixer-text transition hover:border-flixer-accent/50 hover:bg-flixer-primary/20 disabled:opacity-40"
            :disabled="rebuilding"
            @click="rebuild"
          >
            {{ rebuilding ? t('admin.dashboard.rebuilding') : t('admin.dashboard.rebuild') }}
          </Button>
        </div>

        <div class="flex items-center justify-between gap-2 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 py-2">
          <div class="min-w-0">
            <p class="font-semibold text-flixer-text">{{ t('admin.pages.ai') }}</p>
            <p class="truncate text-flixer-muted">
              {{ data.ai?.service?.modelReady ? t('admin.dashboard.aiReady', { profile: data.ai.service.activeProfile }) : data.ai?.configuration.enabled ? t('admin.dashboard.aiStarting') : t('admin.dashboard.disabled') }}
            </p>
          </div>
          <router-link :to="{ name: 'admin', query: { tab: 'settings', page: 'ai' } }" class="shrink-0 text-[11px] font-semibold text-flixer-accent hover:underline">
            {{ t('admin.dashboard.configure') }}
          </router-link>
        </div>
      </div>
    </template>
    <p v-else class="text-xs text-flixer-muted">{{ t('common.loading') }}</p>
  </AdminSection>
</template>
