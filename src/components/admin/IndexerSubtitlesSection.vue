<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listSettings, type IndexerSubtitleSetting } from '../../api'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import AdminSection from './AdminSection.vue'
import StatusPill from './StatusPill.vue'
import SubtitlesSettingsModal from './SubtitlesSettingsModal.vue'

const { t } = useI18n()

const stored = ref<Partial<IndexerSubtitleSetting> | undefined>()
const loading = ref(true)
const error = ref('')

const isConfigured = computed(() => Boolean(stored.value?.apiKey))
const languagesDisplay = computed(() => (stored.value?.languages?.length ? stored.value.languages.join(', ') : 'en'))

async function load() {
  try {
    const [requestError, settings] = await catchError(listSettings())
    if (requestError) {
      error.value = describeRequestError(requestError, t('admin.indexer.subtitles.error'))
    } else {
      stored.value = settings.find((setting) => setting.key === 'indexer_subtitles')?.value as Partial<IndexerSubtitleSetting> | undefined
      error.value = ''
    }
  } finally {
    loading.value = false
  }
}

async function configure() {
  const saved = await openModal<boolean>(SubtitlesSettingsModal, { props: { stored: stored.value } }).catch(() => false)
  if (saved) await load()
}

onMounted(load)
</script>

<template>
  <AdminSection :title="t('admin.indexer.subtitles.title')" :description="t('admin.indexer.subtitles.description')" icon="lucide:captions">
    <template #actions>
      <StatusPill v-if="!error && !loading" :tone="isConfigured ? 'good' : 'neutral'">
        {{ isConfigured ? t('admin.indexer.subtitles.configured') : t('admin.indexer.subtitles.notConfigured') }}
      </StatusPill>
      <UiButton type="button" variant="primary" size="xs" :disabled="loading" @click="configure">
        {{ t('admin.indexer.subtitles.configure') }}
      </UiButton>
    </template>

    <p v-if="error" role="alert" class="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ error }}</p>

    <div v-else class="grid gap-3 sm:grid-cols-3">
      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
        <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.indexer.subtitles.languages') }}</p>
        <p class="mt-1 font-mono text-sm font-semibold text-flixer-text">{{ languagesDisplay }}</p>
      </div>
      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
        <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.indexer.subtitles.username') }}</p>
        <p class="mt-1 truncate text-sm font-semibold text-flixer-text">{{ stored?.username || '—' }}</p>
      </div>
      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
        <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('admin.indexer.subtitles.autoFetch') }}</p>
        <p class="mt-1 text-sm font-semibold text-flixer-text">{{ stored?.autoFetch ? t('common.enabled') : t('common.disabled') }}</p>
      </div>
    </div>
  </AdminSection>
</template>
