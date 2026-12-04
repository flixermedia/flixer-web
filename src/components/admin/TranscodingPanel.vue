<script setup lang="ts">
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from '@ui-sdk/vue/slider'
import { computed, onMounted, reactive, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { listSettings, updateSetting, type ServerSetting, type SettingRequestValue } from '../../api'
import { getTranscodingCapabilities, testTranscoding, type TranscodingCapabilities, type TranscodingTestResult } from '../../api/admin'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import AdminSection from './AdminSection.vue'
import AdminSkeleton from './AdminSkeleton.vue'
import StatusPill from './StatusPill.vue'
import { Input } from '@ui-sdk/vue/input'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'

const HW_ACCEL = [
  { value: 'none', label: 'admin.transcoding.noneSoftware' },
  { value: 'nvenc', label: 'admin.transcoding.nvidiaNvenc' },
  { value: 'qsv', label: 'admin.transcoding.intelQuickSync' },
  { value: 'vaapi', label: 'admin.transcoding.vaapi' },
  { value: 'amf', label: 'admin.transcoding.amdAmf' },
]
const PRESETS = [
  ['ultrafast', 'presetUltrafast'],
  ['superfast', 'presetSuperfast'],
  ['veryfast', 'presetVeryfast'],
  ['faster', 'presetFaster'],
  ['fast', 'presetFast'],
  ['medium', 'presetMedium'],
  ['slow', 'presetSlow'],
] as const

const { t } = useI18n()
const crfHintId = useId()
const form = reactive({ hwAccel: 'none', preset: 'veryfast', crf: 23, threads: 0, maxBitrateMbps: 0, maxConcurrent: '' as number | '', gpuDevices: null as string[] | null })
const saved = ref<Record<string, unknown>>({})
const capabilities = ref<TranscodingCapabilities | null>(null)
const testResult = ref<TranscodingTestResult | null>(null)
const isTesting = ref(false)
const isLoading = ref(true)
const isSaving = ref(false)

const inputClass = 'mt-1.5 w-full h-10 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60'

const capabilityMap = computed(() => new Map((capabilities.value?.encoders ?? []).map((entry) => [entry.id, entry])))
const selectedCapability = computed(() => capabilityMap.value.get(form.hwAccel))
const matchingGpus = computed(() => (capabilities.value?.gpus ?? []).filter((gpu) => gpu.hwAccel === form.hwAccel))

function isGpuSelected(id: string): boolean {
  if (form.gpuDevices === null) return true
  return form.gpuDevices.includes(id)
}

function toggleGpuDevice(id: string) {
  const allIds = matchingGpus.value.map((gpu) => gpu.id)
  if (allIds.length === 0) return
  const current = form.gpuDevices === null ? allIds : form.gpuDevices.filter((entry) => allIds.includes(entry))
  const next = current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]
  if (next.length === 0) return
  form.gpuDevices = next.length === allIds.length ? null : next
}
const hwOptions = computed(() =>
  HW_ACCEL.map((option) => {
    const cap = capabilityMap.value.get(option.value)
    const suffix = cap ? (cap.available ? (capabilities.value?.recommendedHwAccel === option.value && option.value !== 'none' ? ` · ${t('admin.transcoding.recommended')}` : '') : ` · ${t('admin.transcoding.encoderUnavailable')}`) : ''
    return {
      value: option.value,
      label: `${t(option.label)}${suffix}`,
    }
  }),
)

function number(value: unknown, fallback: number): number {
  return typeof value === 'number' ? value : fallback
}

async function load() {
  try {
    const [[error, settings], [, caps]] = await Promise.all([
      catchError(listSettings()),
      catchError(getTranscodingCapabilities()),
    ])
    if (caps) {
      capabilities.value = caps
    }
    if (error) {
      console.error('[transcoding] failed to load settings', error)
      notify.error(describeRequestError(error, t('admin.transcoding.loadFailed')))
    } else {
      const values = Object.fromEntries(settings.map((setting: ServerSetting) => [setting.key, setting.value]))
      saved.value = values
      form.hwAccel = typeof values.transcode_hw_accel === 'string' ? values.transcode_hw_accel : 'none'
      form.preset = typeof values.transcode_preset === 'string' ? values.transcode_preset : 'veryfast'
      form.crf = number(values.transcode_crf, 23)
      form.threads = number(values.transcode_threads, 0)
      form.maxBitrateMbps = number(values.transcode_max_bitrate_kbps, 0) / 1000
      form.maxConcurrent = typeof values.transcode_max_concurrent === 'number' ? values.transcode_max_concurrent : ''
      form.gpuDevices = Array.isArray(values.transcode_gpu_devices)
        ? values.transcode_gpu_devices.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
        : null
    }
  } finally {
    isLoading.value = false
  }
}

function whole(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

async function runTest() {
  if (isTesting.value || isLoading.value) return
  isTesting.value = true
  testResult.value = null
  try {
    const [error, result] = await catchError(
      testTranscoding({
        hwAccel: form.hwAccel,
        preset: form.preset,
        crf: Number(form.crf) || 23,
        threads: Number(form.threads) || 0,
        maxBitrateMbps: Number(form.maxBitrateMbps) || 0,
      }),
    )
    if (error) {
      testResult.value = {
        ok: false,
        hwAccel: form.hwAccel,
        durationMs: 0,
        error: describeRequestError(error, t('errors.generic')),
      }
    } else {
      testResult.value = result
    }
  } finally {
    isTesting.value = false
  }
}

async function save() {
  const bitrate = Math.round(Number(form.maxBitrateMbps) * 1000)
  const concurrent = form.maxConcurrent === '' ? null : Number(form.maxConcurrent)
  if (!whole(Number(form.crf), 16, 32) || !whole(Number(form.threads), 0, 64) || !whole(bitrate, 0, 500_000) || (concurrent !== null && !whole(concurrent, 0, 100))) {
    notify.error(t('admin.transcoding.invalid'))
    return
  }

  const changes: [string, SettingRequestValue][] = [
    ['transcode_hw_accel', form.hwAccel],
    ['transcode_preset', form.preset],
    ['transcode_crf', Number(form.crf)],
    ['transcode_threads', Number(form.threads)],
    ['transcode_max_bitrate_kbps', bitrate],
    ['transcode_max_concurrent', concurrent],
    ['transcode_gpu_devices', form.gpuDevices],
  ]
  isSaving.value = true
  try {
    let requestError: Error | undefined
    for (const [key, value] of changes) {
      if (JSON.stringify(saved.value[key] ?? null) !== JSON.stringify(value ?? null)) {
        const [error] = await catchError(updateSetting(key, value))
        if (error) {
          requestError = error
          break
        }
      }
    }
    if (requestError) {
      console.error('[transcoding] failed to save settings', requestError)
      notify.error(describeRequestError(requestError, t('admin.transcoding.saveFailed')))
    } else {
      notify.success(t('admin.transcoding.saved'))
    }
  } finally {
    isSaving.value = false
    await load()
  }
}

onMounted(load)
</script>

<template>
  <div class="flex flex-col gap-6">
    <AdminSection :title="t('admin.transcoding.title')" :description="t('admin.transcoding.description')" icon="lucide:clapperboard">
      <template #actions>
        <div class="flex flex-wrap items-center gap-2">
          <UiButton variant="secondary" size="xs" :disabled="isLoading || isTesting || capabilities?.reachable === false" @click="runTest">
            <Icon icon="lucide:play" class="size-3.5" aria-hidden="true" />
            <span>{{ isTesting ? t('admin.transcoding.testing') : t('admin.transcoding.testTranscode') }}</span>
          </UiButton>
          <UiButton variant="primary" size="xs" :disabled="isLoading || isSaving" @click="save">{{ t('common.save') }}</UiButton>
        </div>
      </template>
      <AdminSkeleton v-if="isLoading" variant="fields" :rows="6" />
      <div v-else class="flex flex-col gap-4">
        <div v-if="capabilities" class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-semibold text-flixer-text">{{ t('admin.transcoding.statusTitle') }}</span>
              <StatusPill :tone="!capabilities.reachable ? 'bad' : capabilities.ffmpegAvailable ? 'good' : 'bad'">
                {{ !capabilities.reachable ? t('admin.transcoding.streamerOffline') : capabilities.ffmpegAvailable ? t('admin.transcoding.ffmpegReady', { version: capabilities.ffmpegVersion || 'ready' }) : t('admin.transcoding.ffmpegMissing') }}
              </StatusPill>
            </div>
            <span class="font-mono text-[11px] text-flixer-muted">
              {{ capabilities.vaapiDevices?.length ? t('admin.transcoding.driDevices', { devices: capabilities.vaapiDevices.join(', ') }) : t('admin.transcoding.noDriDevices') }}
            </span>
          </div>

          <div v-if="capabilities.encoders?.length" class="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <div
              v-for="item in HW_ACCEL"
              :key="item.value"
              :title="capabilityMap.get(item.value)?.reason || ''"
              class="flex flex-col justify-between gap-1 rounded-lg border px-3 py-2 text-xs"
              :class="
                capabilityMap.get(item.value)?.available
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-flixer-text'
                  : 'border-flixer-border/50 bg-flixer-surface/40 text-flixer-muted'
              "
            >
              <span class="truncate font-semibold">{{ t(item.label) }}</span>
              <div class="flex items-center justify-between gap-2">
                <span class="font-mono text-[10px] opacity-80">{{ capabilityMap.get(item.value)?.codec }}</span>
                <StatusPill :tone="capabilityMap.get(item.value)?.available ? 'good' : 'neutral'">
                  {{ capabilityMap.get(item.value)?.available ? (capabilities.recommendedHwAccel === item.value && item.value !== 'none' ? t('admin.transcoding.recommended') : t('admin.transcoding.encoderReady')) : t('admin.transcoding.encoderUnavailable') }}
                </StatusPill>
              </div>
            </div>
          </div>
        </div>

        <p
          v-if="testResult"
          role="status"
          class="rounded-xl border px-3.5 py-2.5 text-xs"
          :class="testResult.ok ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-red-400/30 bg-red-500/10 text-red-200'"
        >
          {{ testResult.ok ? t('admin.transcoding.testPassed', { hwAccel: testResult.hwAccel, durationMs: testResult.durationMs }) : t('admin.transcoding.testFailed', { error: testResult.error }) }}
        </p>

        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
          <div class="grid gap-4 md:grid-cols-2">
            <label class="text-xs font-medium text-flixer-muted">
              {{ t('admin.transcoding.hardwareAcceleration') }}
              <UiSelect v-model="form.hwAccel" :options="hwOptions" class="mt-1.5" />
              <span v-if="selectedCapability && !selectedCapability.available && selectedCapability.reason" class="mt-1.5 block text-amber-300">
                {{ selectedCapability.reason }}
              </span>
              <span v-else class="mt-1.5 block font-normal leading-5">{{ t('admin.transcoding.hardwareHint') }}</span>
            </label>
            <label class="text-xs font-medium text-flixer-muted">
              {{ t('admin.transcoding.encoderPreset') }}
              <UiSelect v-model="form.preset" :options="PRESETS.map(([value, key]) => ({ value, label: t(`admin.transcoding.${key}`) }))" class="mt-1.5" />
              <span class="mt-1.5 block font-normal leading-5">{{ t('admin.transcoding.presetHint') }}</span>
            </label>
          </div>

          <div v-if="matchingGpus.length > 0" class="mt-4 border-t border-flixer-border/60 pt-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p class="text-xs font-medium text-flixer-text">{{ t('admin.transcoding.gpuDevicesLabel') }}</p>
                <p class="mt-0.5 text-xs text-flixer-muted">{{ t('admin.transcoding.gpuDevicesHint') }}</p>
              </div>
              <UiButton
                v-if="form.gpuDevices !== null"
                variant="secondary"
                size="xs"
                @click="form.gpuDevices = null"
              >
                {{ t('admin.transcoding.gpuDevicesAll') }}
              </UiButton>
            </div>
            <div class="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <button
                v-for="gpu in matchingGpus"
                :key="gpu.id"
                type="button"
                role="checkbox"
                :aria-checked="isGpuSelected(gpu.id)"
                class="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-xs transition"
                :class="
                  isGpuSelected(gpu.id)
                    ? 'border-flixer-accent/60 bg-flixer-primary/15 text-flixer-text'
                    : 'border-flixer-border/60 bg-flixer-surface/40 text-flixer-muted hover:border-flixer-border'
                "
                @click="toggleGpuDevice(gpu.id)"
              >
                <span class="min-w-0">
                  <span class="block truncate font-semibold">{{ gpu.name }}</span>
                  <span class="block font-mono text-[10px] opacity-75">GPU {{ gpu.id }}</span>
                </span>
                <Icon
                  :icon="isGpuSelected(gpu.id) ? 'lucide:check-square' : 'lucide:square'"
                  class="size-4 shrink-0"
                  :class="isGpuSelected(gpu.id) ? 'text-flixer-accent' : 'text-flixer-muted'"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </div>

        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
          <div class="grid gap-4 md:grid-cols-2">
            <div class="text-xs font-medium text-flixer-muted">
              <div class="flex items-center justify-between gap-2">
                <span>{{ t('admin.transcoding.constantRateFactor') }}</span>
                <span class="rounded-full border border-flixer-accent/30 bg-flixer-primary/15 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-flixer-accent">{{ form.crf }}</span>
              </div>
              <Slider v-model:value="form.crf" :min="16" :max="32" class="mt-3 min-w-0" data-agent-hidden>
                <SliderControl class="h-4 cursor-pointer">
                  <SliderTrack class="h-1.5 rounded-full bg-flixer-border">
                    <SliderIndicator class="bg-flixer-primary" />
                    <SliderThumb
                      :aria-label="t('admin.transcoding.constantRateFactor')"
                      :aria-describedby="crfHintId"
                      class="border-0 bg-flixer-primary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-flixer-primary"
                    />
                  </SliderTrack>
                </SliderControl>
              </Slider>
              <span :id="crfHintId" class="mt-2 block font-normal leading-5">{{ t('admin.transcoding.crfHint') }}</span>
            </div>

            <label class="text-xs font-medium text-flixer-muted">
              {{ t('admin.transcoding.maximumStreamingBitrate') }}
              <Input :model-value="String(form.maxBitrateMbps)" type="number" min="0" step="0.5" :class="inputClass" @update:model-value="form.maxBitrateMbps = Number($event)" />
              <span class="mt-1.5 block font-normal leading-5">{{ t('admin.transcoding.bitrateHint') }}</span>
            </label>

            <label class="text-xs font-medium text-flixer-muted">
              {{ t('admin.transcoding.concurrentTranscodes') }}
              <Input :model-value="form.maxConcurrent === '' ? '' : String(form.maxConcurrent)" type="number" min="0" max="100" :class="inputClass" @update:model-value="form.maxConcurrent = $event === '' ? '' : Number($event)" />
              <span class="mt-1.5 block font-normal leading-5">{{ t('admin.transcoding.concurrentHint') }}</span>
            </label>

            <label class="text-xs font-medium text-flixer-muted">
              {{ t('admin.transcoding.encodingThreads') }}
              <Input :model-value="String(form.threads)" type="number" min="0" max="64" :class="inputClass" @update:model-value="form.threads = Number($event)" />
              <span class="mt-1.5 block font-normal leading-5">{{ t('admin.transcoding.threadsHint') }}</span>
            </label>
          </div>
        </div>
      </div>
    </AdminSection>
  </div>
</template>
