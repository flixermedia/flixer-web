<script setup lang="ts">
import { Input } from '@ui-sdk/vue/input'
import { computed, onMounted, ref } from 'vue'
import { listSettings, updateSetting } from '../../api'
import { getCloudStatus, type CloudEntitlementStatus } from '../../api/cloud'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import AdminSection from './AdminSection.vue'
import AdminSkeleton from './AdminSkeleton.vue'
import AdminToggle from './AdminToggle.vue'
import UiButton from '../ui/UiButton.vue'

interface FlixerDatabaseSettingValue {
  contributeEnabled?: boolean
  readEnabled?: boolean
  endpointUrl?: string
}

const loading = ref(true)
const saving = ref(false)
const cloudStatus = ref<CloudEntitlementStatus | null>(null)
const contributeEnabled = ref(true)
const readEnabled = ref(true)
const endpointUrl = ref('')

const isCloudConnected = computed(() => Boolean(cloudStatus.value?.connected && !cloudStatus.value?.stale))

async function load() {
  loading.value = true
  try {
    const [settings, cloud] = await Promise.all([listSettings(), getCloudStatus()])
    cloudStatus.value = cloud
    const stored = settings.find((s) => s.key === 'indexer_flixer_database')?.value as FlixerDatabaseSettingValue | undefined
    contributeEnabled.value = stored?.contributeEnabled !== false
    readEnabled.value = stored?.readEnabled !== false
    endpointUrl.value = typeof stored?.endpointUrl === 'string' ? stored.endpointUrl : ''
  } catch (err) {
    notify.error(describeRequestError(err, 'Failed to load Flixer Database settings.'))
  } finally {
    loading.value = false
  }
}

async function save() {
  saving.value = true
  const payload: FlixerDatabaseSettingValue = {
    contributeEnabled: contributeEnabled.value,
    readEnabled: isCloudConnected.value ? readEnabled.value : false,
    ...(endpointUrl.value.trim() ? { endpointUrl: endpointUrl.value.trim() } : {}),
  }
  const [err] = await catchError(updateSetting('indexer_flixer_database', payload))
  saving.value = false
  if (err) {
    notify.error(describeRequestError(err, 'Failed to save Flixer Database settings.'))
    return
  }
  notify.success('Flixer Database settings saved.')
}

onMounted(load)
</script>

<template>
  <AdminSection
    title="Flixer Database"
    description="Community-powered metadata, lyrics, intro timings, and WebP image cache shared across Flixer servers."
  >
    <AdminSkeleton v-if="loading" />
    <div v-else class="space-y-4">
      <div class="rounded-lg border border-flixer-border bg-flixer-surface/40 p-4 space-y-4">
        <div class="flex items-start justify-between gap-4">
          <div>
            <h3 class="text-sm font-semibold text-flixer-text">Contribute metadata to Flixer Database</h3>
            <p class="mt-0.5 text-xs text-flixer-muted">
              Enabled by default. Automatically shares anonymous metadata, lyrics, intro/outro segments, and WebP (q=75) artwork fetched from upstream providers.
            </p>
          </div>
          <AdminToggle v-model="contributeEnabled" aria-label="Contribute metadata to Flixer Database" />
        </div>

        <div class="border-t border-flixer-border pt-4 flex items-start justify-between gap-4">
          <div>
            <div class="flex items-center gap-2">
              <h3 class="text-sm font-semibold text-flixer-text">Read from Flixer Database first</h3>
              <span
                class="rounded px-1.5 py-0.5 text-[10px] font-medium"
                :class="isCloudConnected ? 'bg-emerald-500/20 text-emerald-200' : 'bg-amber-500/20 text-amber-200'"
              >
                {{ isCloudConnected ? 'Flixer Cloud Connected' : 'Requires Flixer Cloud' }}
              </span>
            </div>
            <p class="mt-0.5 text-xs text-flixer-muted">
              Intercepts IMDB, TheTVDB, TheAudioDB, Discogs, MusicBrainz, LRCLIB, TheIntroDB, Unison, IntroDB, and TMDB lookups, returning cached results immediately and falling back only for missing pieces.
            </p>
          </div>
          <AdminToggle
            v-model="readEnabled"
            :disabled="!isCloudConnected"
            aria-label="Read from Flixer Database first"
          />
        </div>

        <div v-if="!isCloudConnected" class="rounded border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          Connect your Flixer Cloud account under the <strong>Cloud</strong> tab to enable reading from Flixer Database.
        </div>

        <div class="border-t border-flixer-border pt-4 space-y-1.5">
          <label class="block text-xs font-medium text-flixer-text">Custom Flixer Database URL (optional)</label>
          <Input
            v-model="endpointUrl"
            placeholder="https://cloud.flixer.dev/api"
            class="max-w-md"
          />
        </div>
      </div>

      <div class="flex justify-end">
        <UiButton :disabled="saving" @click="save">
          {{ saving ? 'Saving...' : 'Save Settings' }}
        </UiButton>
      </div>
    </div>
  </AdminSection>
</template>
