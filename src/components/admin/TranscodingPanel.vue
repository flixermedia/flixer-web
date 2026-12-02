<script setup lang="ts">
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from '@ui-sdk/vue/slider'
import { onMounted, reactive, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { listSettings, updateSetting, type ServerSetting, type SettingRequestValue } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import AdminSection from './AdminSection.vue'
import AdminSkeleton from './AdminSkeleton.vue'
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
const form = reactive({ hwAccel: 'none', preset: 'veryfast', crf: 23, threads: 0, maxBitrateMbps: 0, maxConcurrent: '' as number | '' })
const saved = ref<Record<string, unknown>>({})
const isLoading = ref(true)
const isSaving = ref(false)

const inputClass = 'mt-1.5 w-full h-10 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60'

function number(value: unknown, fallback: number): number {
  return typeof value === 'number' ? value : fallback
}

async function load() {
  try {
    const [error, settings] = await catchError(listSettings())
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
    }
  } finally {
    isLoading.value = false
  }
}

function whole(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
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
  ]
  isSaving.value = true
  try {
    let requestError: Error | undefined
    for (const [key, value] of changes) {
      if (saved.value[key] !== value) {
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
        <UiButton variant="primary" size="xs" :disabled="isLoading || isSaving" @click="save">{{ t('common.save') }}</UiButton>
      </template>
      <AdminSkeleton v-if="isLoading" variant="fields" :rows="6" />
      <div v-else class="flex flex-col gap-4">
        <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
          <div class="grid gap-4 md:grid-cols-2">
            <label class="text-xs font-medium text-flixer-muted">
              {{ t('admin.transcoding.hardwareAcceleration') }}
              <UiSelect v-model="form.hwAccel" :options="HW_ACCEL.map((option) => ({ value: option.value, label: t(option.label) }))" class="mt-1.5" />
              <span class="mt-1.5 block font-normal leading-5">{{ t('admin.transcoding.hardwareHint') }}</span>
            </label>
            <label class="text-xs font-medium text-flixer-muted">
              {{ t('admin.transcoding.encoderPreset') }}
              <UiSelect v-model="form.preset" :options="PRESETS.map(([value, key]) => ({ value, label: t(`admin.transcoding.${key}`) }))" class="mt-1.5" />
              <span class="mt-1.5 block font-normal leading-5">{{ t('admin.transcoding.presetHint') }}</span>
            </label>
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
