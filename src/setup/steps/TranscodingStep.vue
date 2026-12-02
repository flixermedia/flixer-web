<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getTranscodingCapabilities, type TranscodingCapabilities } from '../../api/admin'
import TextInput from '../../components/ui/TextInput.vue'
import AdvancedOptionsToggle from '../AdvancedOptionsToggle.vue'
import OptionCard from '../OptionCard.vue'
import SetupNotice from '../SetupNotice.vue'
import StepFrame from '../StepFrame.vue'
import { WIZARD_KEY } from '../stepContract'
import { useSettingsLoader } from '../useSettingsLoader'

const { t } = useI18n()
const wizard = inject(WIZARD_KEY)!
const { fetchSettings, saveSettings } = useSettingsLoader()

const busy = ref(false)
const message = ref('')
const capabilities = ref<TranscodingCapabilities | null>(null)

// Basic
const hwAccel = ref('none')
const originalQualityAccess = ref<'admins' | 'everyone'>('admins')

// Advanced
const preset = ref('veryfast')
const crf = ref('23')
const maxConcurrent = ref('')
const maxBitrateKbps = ref('0')
const threads = ref('0')
const cropMovies = ref(true)
const cropTv = ref(true)
const cropTrailers = ref(true)
const widevineEnabled = ref(false)
const widevineLicenseUrl = ref('')

const hwOptions = [
  { id: 'none', icon: 'lucide:cpu', titleKey: 'setup.transcoding.hw.none.title', descKey: 'setup.transcoding.hw.none.desc' },
  { id: 'nvenc', icon: 'lucide:zap', titleKey: 'setup.transcoding.hw.nvenc.title', descKey: 'setup.transcoding.hw.nvenc.desc' },
  { id: 'qsv', icon: 'lucide:layers', titleKey: 'setup.transcoding.hw.qsv.title', descKey: 'setup.transcoding.hw.qsv.desc' },
  { id: 'vaapi', icon: 'lucide:monitor-play', titleKey: 'setup.transcoding.hw.vaapi.title', descKey: 'setup.transcoding.hw.vaapi.desc' },
  { id: 'amf', icon: 'lucide:flame', titleKey: 'setup.transcoding.hw.amf.title', descKey: 'setup.transcoding.hw.amf.desc' },
]

const capabilityMap = computed(() => new Map((capabilities.value?.encoders ?? []).map((entry) => [entry.id, entry])))

const advancedCustomizedCount = computed(() => {
  let count = 0
  if (preset.value !== 'veryfast') count += 1
  if (crf.value !== '23') count += 1
  if (maxConcurrent.value.trim()) count += 1
  if (maxBitrateKbps.value !== '0') count += 1
  if (threads.value !== '0') count += 1
  if (!cropMovies.value || !cropTv.value || !cropTrailers.value) count += 1
  if (widevineEnabled.value) count += 1
  return count
})

onMounted(async () => {
  const [s, caps] = await Promise.all([
    fetchSettings(),
    getTranscodingCapabilities().catch(() => null),
  ])
  if (caps) capabilities.value = caps
  if (typeof s.transcode_hw_accel === 'string') hwAccel.value = s.transcode_hw_accel
  if (s.original_quality_access === 'everyone' || s.original_quality_access === 'admins') originalQualityAccess.value = s.original_quality_access
  if (typeof s.transcode_preset === 'string') preset.value = s.transcode_preset
  if (typeof s.transcode_crf === 'number') crf.value = String(s.transcode_crf)
  if (typeof s.transcode_max_concurrent === 'number') maxConcurrent.value = String(s.transcode_max_concurrent)
  if (typeof s.transcode_max_bitrate_kbps === 'number') maxBitrateKbps.value = String(s.transcode_max_bitrate_kbps)
  if (typeof s.transcode_threads === 'number') threads.value = String(s.transcode_threads)
  if (typeof s.player_crop_movies === 'boolean') cropMovies.value = s.player_crop_movies
  if (typeof s.player_crop_tv === 'boolean') cropTv.value = s.player_crop_tv
  if (typeof s.player_crop_trailers === 'boolean') cropTrailers.value = s.player_crop_trailers
  if (typeof s.widevine_drm_enabled === 'boolean') widevineEnabled.value = s.widevine_drm_enabled
  if (typeof s.widevine_license_server_url === 'string') widevineLicenseUrl.value = s.widevine_license_server_url
})

async function submit(): Promise<boolean> {
  busy.value = true
  message.value = ''
  try {
    const err = await saveSettings({
      transcode_hw_accel: hwAccel.value,
      original_quality_access: originalQualityAccess.value,
      transcode_preset: preset.value.trim() || 'veryfast',
      transcode_crf: Number(crf.value) || 23,
      transcode_max_concurrent: maxConcurrent.value.trim() ? Number(maxConcurrent.value) : null,
      transcode_max_bitrate_kbps: Number(maxBitrateKbps.value) || 0,
      transcode_threads: Number(threads.value) || 0,
      player_crop_movies: cropMovies.value,
      player_crop_tv: cropTv.value,
      player_crop_trailers: cropTrailers.value,
      widevine_drm_enabled: widevineEnabled.value,
      widevine_license_server_url: widevineLicenseUrl.value.trim(),
    })
    if (err) {
      message.value = err
      return false
    }
    wizard.progress.value.completedSteps = [...new Set([...wizard.progress.value.completedSteps, 'transcoding'])]
    return true
  } finally {
    busy.value = false
  }
}

defineExpose({ submit })
</script>

<template>
  <StepFrame :title="t('setup.transcoding.title')" :description="t('setup.transcoding.description')" optional>
    <div class="flex flex-col gap-3">
      <span class="text-xs font-semibold tracking-wider text-flixer-muted uppercase">{{ t('setup.transcoding.hwAccel') }}</span>
      <div class="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <button
          v-for="opt in hwOptions"
          :key="opt.id"
          type="button"
          class="flex flex-col gap-1.5 rounded-xl border p-3.5 text-left transition"
          :class="
            hwAccel === opt.id
              ? 'border-flixer-accent/60 bg-flixer-primary/15 ring-1 ring-flixer-accent/30'
              : 'border-flixer-border/80 bg-flixer-surface/50 hover:border-flixer-border'
          "
          @click="hwAccel = opt.id"
        >
          <div class="flex items-center justify-between gap-2">
            <Icon :icon="opt.icon" class="size-4" :class="hwAccel === opt.id ? 'text-flixer-accent' : 'text-flixer-muted'" aria-hidden="true" />
            <div class="flex items-center gap-1.5">
              <span
                v-if="capabilityMap.get(opt.id)"
                class="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                :class="
                  capabilityMap.get(opt.id)?.available
                    ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                    : 'border-flixer-border bg-flixer-background/60 text-flixer-muted'
                "
              >
                {{ capabilityMap.get(opt.id)?.available ? (capabilities?.recommendedHwAccel === opt.id && opt.id !== 'none' ? t('admin.transcoding.recommended') : t('admin.transcoding.encoderReady')) : t('admin.transcoding.encoderUnavailable') }}
              </span>
              <Icon v-if="hwAccel === opt.id" icon="lucide:check-circle-2" class="size-4 text-flixer-accent" aria-hidden="true" />
            </div>
          </div>
          <span class="text-sm font-semibold text-flixer-text">{{ t(opt.titleKey) }}</span>
          <span class="text-xs leading-4 text-flixer-muted">{{ t(opt.descKey) }}</span>
        </button>
      </div>
    </div>

    <OptionCard
      :model-value="originalQualityAccess === 'everyone'"
      icon="lucide:sparkles"
      :title="t('setup.transcoding.originalQuality')"
      :description="t('setup.transcoding.originalQualityDesc')"
      :disabled="busy"
      @update:model-value="(val) => (originalQualityAccess = val ? 'everyone' : 'admins')"
    />

    <AdvancedOptionsToggle :hint="t('setup.transcoding.advancedHint')" :customized-count="advancedCustomizedCount">
      <div class="grid gap-3 sm:grid-cols-2">
        <TextInput v-model.trim="preset" :label="t('setup.transcoding.preset')" placeholder="veryfast" :disabled="busy" />
        <TextInput v-model.trim="crf" type="number" :label="t('setup.transcoding.crf')" placeholder="23" :disabled="busy" />
        <TextInput v-model.trim="maxConcurrent" type="number" :label="t('setup.transcoding.maxConcurrent')" placeholder="Unlimited" :disabled="busy" />
        <TextInput v-model.trim="maxBitrateKbps" type="number" :label="t('setup.transcoding.maxBitrate')" placeholder="0 (Unlimited)" :disabled="busy" />
        <TextInput v-model.trim="threads" type="number" :label="t('setup.transcoding.threads')" placeholder="0 (Auto)" :disabled="busy" />
      </div>

      <div class="grid gap-2.5 sm:grid-cols-3">
        <OptionCard v-model="cropMovies" icon="lucide:crop" :title="t('setup.transcoding.cropMovies')" :disabled="busy" />
        <OptionCard v-model="cropTv" icon="lucide:crop" :title="t('setup.transcoding.cropTv')" :disabled="busy" />
        <OptionCard v-model="cropTrailers" icon="lucide:crop" :title="t('setup.transcoding.cropTrailers')" :disabled="busy" />
      </div>

      <OptionCard v-model="widevineEnabled" icon="lucide:lock" :title="t('setup.transcoding.widevine')" :description="t('setup.transcoding.widevineDesc')" :disabled="busy">
        <TextInput v-model.trim="widevineLicenseUrl" :label="t('setup.transcoding.widevineUrl')" placeholder="https://license.example.com" :disabled="busy" />
      </OptionCard>
    </AdvancedOptionsToggle>

    <SetupNotice v-if="message" kind="error">{{ message }}</SetupNotice>
  </StepFrame>
</template>
