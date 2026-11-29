<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import UiButton from './UiButton.vue'

withDefaults(
  defineProps<{
    hasMore: boolean
    loading?: boolean
    failed?: boolean
    setSentinel: (el: unknown) => void
  }>(),
  {
    loading: false,
    failed: false,
  },
)

const emit = defineEmits<{ retry: [] }>()
const { t } = useI18n()
</script>

<template>
  <div v-if="hasMore || loading || failed" class="mt-6 flex flex-col items-center gap-3 py-4">
    <div v-if="hasMore && !failed" :ref="setSentinel" class="h-1 w-full" aria-hidden="true" />
    <p v-if="loading" class="text-xs text-flixer-muted" role="status">{{ t('common.loading') }}</p>
    <div v-if="failed" class="flex items-center gap-3 text-sm text-red-400" role="alert">
      <span>{{ t('home.loadError') }}</span>
      <UiButton variant="secondary" size="sm" @click="emit('retry')">{{ t('home.retry') }}</UiButton>
    </div>
  </div>
</template>
