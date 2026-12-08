<script setup lang="ts">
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

type FlixerDatabaseSettingValue = {
  contributeEnabled?: boolean
  readEnabled?: boolean
  requireComplete?: boolean
  endpointUrl?: string
}

const loading = ref(true)
const saving = ref(false)
const cloudStatus = ref<CloudEntitlementStatus | null>(null)
const contributeEnabled = ref(true)
const readEnabled = ref(true)
const requireComplete = ref(true)
const existingValue = ref<FlixerDatabaseSettingValue | null>(null)

const isCloudConnected = computed(() => Boolean(cloudStatus.value?.connected && !cloudStatus.value?.stale))

async function load() {
  loading.value = true
  try {
    const [settings, cloud] = await Promise.all([listSettings(), getCloudStatus()])
    cloudStatus.value = cloud
    const stored = settings.find((s) => s.key === 'indexer_flixer_database')?.value as FlixerDatabaseSettingValue | undefined
    existingValue.value = stored ?? null
    contributeEnabled.value = stored?.contributeEnabled !== false
    readEnabled.value = stored?.readEnabled !== false
    requireComplete.value = stored?.requireComplete !== false
  } catch (err) {
    notify.error(describeRequestError(err, 'Failed to load Flixer Database settings.'))
  } finally {
    loading.value = false
  }
}

async function save() {
  saving.value = true
  const payload: FlixerDatabaseSettingValue = {
    ...(existingValue.value ?? {}),
    contributeEnabled: contributeEnabled.value,
    readEnabled: isCloudConnected.value ? readEnabled.value : false,
    requireComplete: requireComplete.value,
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
    <AdminSkeleton v-if="loading" variant="toggles" :rows="2" />
    <div v-else class="space-y-4">
      <div class="rounded-lg border border-flixer-border bg-flixer-surface/40 p-4 space-y-4">
        <AdminToggle
          v-model="contributeEnabled"
          label="Contribute metadata to Flixer Database"
          description="Enabled by default. Automatically shares anonymous metadata, lyrics, intro/outro segments, and WebP (q=75) artwork fetched from upstream providers."
        />

        <div class="border-t border-flixer-border pt-4">
          <AdminToggle
            v-model="requireComplete"
            :disabled="!contributeEnabled"
            label="Only push complete items (with primary photo)"
            description="Enabled by default. Only pushes items to Flixer Database when they have a complete set of metadata (title, year, genres, and overview/artist — lyrics do not count) and at least 1 primary photo."
          />
        </div>

        <div class="border-t border-flixer-border pt-4 space-y-2">
          <div class="flex items-center gap-2">
            <span
              class="rounded px-1.5 py-0.5 text-[10px] font-medium"
              :class="isCloudConnected ? 'bg-emerald-500/20 text-emerald-200' : 'bg-amber-500/20 text-amber-200'"
            >
              {{ isCloudConnected ? 'Flixer Cloud Connected' : 'Requires Flixer Cloud' }}
            </span>
          </div>
          <AdminToggle
            v-model="readEnabled"
            :disabled="!isCloudConnected"
            label="Read from Flixer Database first"
            description="Intercepts IMDB, TheTVDB, TheAudioDB, Discogs, MusicBrainz, LRCLIB, TheIntroDB, Unison, IntroDB, and TMDB lookups, returning cached results immediately and falling back only for missing pieces."
          />
        </div>

        <div v-if="!isCloudConnected" class="rounded border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          Connect your Flixer Cloud account under the <strong>Cloud</strong> tab to enable reading from Flixer Database.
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
