<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listSettings, updateSetting, type ServerSetting, type SettingRequestValue } from '../../api'
import { getTranscodingCapabilities, type TranscodingCapabilities } from '../../api/admin'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'
import AdminSection from './AdminSection.vue'
import AdminSkeleton from './AdminSkeleton.vue'
import AdminToggle from './AdminToggle.vue'
import StatusPill from './StatusPill.vue'

type HardwareMode = 'auto' | 'cpu' | 'gpu'

interface TrickplaySetting {
  enabled: boolean
  intervalSeconds: number
  width: number
  columns: number
  rows: number
  jpegQuality: number
  hardwareMode: HardwareMode
  hwAccel: string
  gpuDevices: string[] | null
}

const DEFAULTS: TrickplaySetting = {
  enabled: true,
  intervalSeconds: 10,
  width: 320,
  columns: 10,
  rows: 10,
  jpegQuality: 85,
  hardwareMode: 'auto',
  hwAccel: 'none',
  gpuDevices: null,
}

const HW_ACCEL = [
  { value: 'nvenc', label: 'admin.transcoding.nvidiaNvenc' },
  { value: 'vaapi', label: 'admin.transcoding.vaapi' },
  { value: 'qsv', label: 'admin.transcoding.intelQuickSync' },
  { value: 'amf', label: 'admin.transcoding.amdAmf' },
  { value: 'none', label: 'admin.transcoding.noneSoftware' },
]

const { t } = useI18n()
const form = reactive<TrickplaySetting>({ ...DEFAULTS })
const capabilities = ref<TranscodingCapabilities | null>(null)
const isLoading = ref(true)
const isSaving = ref(false)

const inputClass =
  'mt-1.5 w-full h-10 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60'

const capabilityMap = computed(() => new Map((capabilities.value?.encoders ?? []).map((entry) => [entry.id, entry])))
const selectedCapability = computed(() => capabilityMap.value.get(form.hwAccel))
const matchingGpus = computed(() => (capabilities.value?.gpus ?? []).filter((gpu) => gpu.hwAccel === form.hwAccel))

const hardwareModeOptions = computed(() => [
  { value: 'auto', label: t('admin.trickplay.modeAuto') },
  { value: 'cpu', label: t('admin.trickplay.modeCpu') },
  { value: 'gpu', label: t('admin.trickplay.modeGpu') },
])

const hwOptions = computed(() =>
  HW_ACCEL.map((option) => {
    const cap = capabilityMap.value.get(option.value)
    const suffix = cap ? (cap.available ? '' : ` (${t('admin.transcoding.unavailableShort')})`) : ''
    return { value: option.value, label: `${t(option.label)}${suffix}` }
  }),
)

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

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

function applySetting(raw: unknown) {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  form.enabled = typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULTS.enabled
  form.intervalSeconds = clampInt(obj.intervalSeconds, 1, 60, DEFAULTS.intervalSeconds)
  form.width = clampInt(obj.width, 160, 640, DEFAULTS.width)
  form.columns = clampInt(obj.columns, 1, 20, DEFAULTS.columns)
  form.rows = clampInt(obj.rows, 1, 20, DEFAULTS.rows)
  form.jpegQuality = clampInt(obj.jpegQuality, 20, 100, DEFAULTS.jpegQuality)
  const mode = obj.hardwareMode
  form.hardwareMode = mode === 'cpu' || mode === 'gpu' || mode === 'auto' ? mode : DEFAULTS.hardwareMode
  form.hwAccel = typeof obj.hwAccel === 'string' && obj.hwAccel ? obj.hwAccel : DEFAULTS.hwAccel
  form.gpuDevices = Array.isArray(obj.gpuDevices)
    ? obj.gpuDevices.filter((item): item is string => typeof item === 'string' && item.length > 0)
    : null
}

async function load() {
  isLoading.value = true
  try {
    const [settingsList, caps] = await Promise.all([
      listSettings(),
      getTranscodingCapabilities().catch(() => null),
    ])
    capabilities.value = caps
    const entry = settingsList.find((item: ServerSetting) => item.key === 'indexer_trickplay')
    if (entry) {
      applySetting(entry.value)
    } else {
      applySetting(null)
    }
    if (form.hardwareMode === 'gpu' && form.hwAccel === 'none' && caps?.recommendedHwAccel && caps.recommendedHwAccel !== 'none') {
      form.hwAccel = caps.recommendedHwAccel
    }
  } catch (error) {
    notify.error(describeRequestError(error, t('admin.trickplay.loadError')))
  } finally {
    isLoading.value = false
  }
}

async function save() {
  isSaving.value = true
  const payload: TrickplaySetting = {
    enabled: Boolean(form.enabled),
    intervalSeconds: clampInt(form.intervalSeconds, 1, 60, DEFAULTS.intervalSeconds),
    width: clampInt(form.width, 160, 640, DEFAULTS.width),
    columns: clampInt(form.columns, 1, 20, DEFAULTS.columns),
    rows: clampInt(form.rows, 1, 20, DEFAULTS.rows),
    jpegQuality: clampInt(form.jpegQuality, 20, 100, DEFAULTS.jpegQuality),
    hardwareMode: form.hardwareMode,
    hwAccel: form.hardwareMode === 'cpu' ? 'none' : form.hwAccel,
    gpuDevices: form.hardwareMode === 'gpu' ? form.gpuDevices : null,
  }
  applySetting(payload)
  const [error] = await catchError(updateSetting('indexer_trickplay', payload as unknown as SettingRequestValue))
  isSaving.value = false
  if (error) {
    notify.error(describeRequestError(error, t('admin.trickplay.saveError')))
    return
  }
  notify.success(t('admin.trickplay.saved'))
}

onMounted(load)
</script>

<template>
  <AdminSection
    :title="t('admin.trickplay.title')"
    :subtitle="t('admin.trickplay.description')"
  >
    <template #actions>
      <UiButton variant="primary" size="xs" :disabled="isLoading || isSaving" @click="save">
        {{ t('common.save') }}
      </UiButton>
    </template>

    <AdminSkeleton v-if="isLoading" variant="fields" :rows="4" />

    <div v-else class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4 py-3.5">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-sm font-medium text-flixer-text">{{ t('admin.trickplay.enabled') }}</span>
            <StatusPill :tone="form.enabled ? 'good' : 'neutral'">
              {{ form.enabled ? t('admin.trickplay.activeBadge') : t('admin.trickplay.disabledBadge') }}
            </StatusPill>
          </div>
          <p class="mt-0.5 text-xs text-flixer-muted">{{ t('admin.trickplay.enabledDescription') }}</p>
        </div>
        <AdminToggle v-model="form.enabled" :label="t('admin.trickplay.enabled')" />
      </div>

      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
        <div class="mb-3">
          <h3 class="text-xs font-semibold uppercase tracking-wide text-flixer-muted">{{ t('admin.trickplay.tileSectionTitle') }}</h3>
          <p class="mt-0.5 text-xs text-flixer-muted">{{ t('admin.trickplay.tileSectionHint') }}</p>
        </div>

        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label class="text-xs font-medium text-flixer-muted">
            {{ t('admin.trickplay.intervalSeconds') }}
            <input
              v-model.number="form.intervalSeconds"
              type="number"
              min="1"
              max="60"
              :disabled="!form.enabled"
              :class="inputClass"
            />
            <span class="mt-1.5 block font-normal leading-5">{{ t('admin.trickplay.intervalHint') }}</span>
          </label>

          <label class="text-xs font-medium text-flixer-muted">
            {{ t('admin.trickplay.width') }}
            <input
              v-model.number="form.width"
              type="number"
              min="160"
              max="640"
              step="10"
              :disabled="!form.enabled"
              :class="inputClass"
            />
            <span class="mt-1.5 block font-normal leading-5">{{ t('admin.trickplay.widthHint') }}</span>
          </label>

          <label class="text-xs font-medium text-flixer-muted">
            {{ t('admin.trickplay.jpegQuality') }}
            <input
              v-model.number="form.jpegQuality"
              type="number"
              min="20"
              max="100"
              :disabled="!form.enabled"
              :class="inputClass"
            />
            <span class="mt-1.5 block font-normal leading-5">{{ t('admin.trickplay.jpegQualityHint') }}</span>
          </label>

          <label class="text-xs font-medium text-flixer-muted">
            {{ t('admin.trickplay.columns') }}
            <input
              v-model.number="form.columns"
              type="number"
              min="1"
              max="20"
              :disabled="!form.enabled"
              :class="inputClass"
            />
            <span class="mt-1.5 block font-normal leading-5">{{ t('admin.trickplay.columnsHint') }}</span>
          </label>

          <label class="text-xs font-medium text-flixer-muted">
            {{ t('admin.trickplay.rows') }}
            <input
              v-model.number="form.rows"
              type="number"
              min="1"
              max="20"
              :disabled="!form.enabled"
              :class="inputClass"
            />
            <span class="mt-1.5 block font-normal leading-5">{{ t('admin.trickplay.rowsHint') }}</span>
          </label>
        </div>
      </div>

      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-xs font-semibold uppercase tracking-wide text-flixer-muted">{{ t('admin.trickplay.hardwareSectionTitle') }}</h3>
            <p class="mt-0.5 text-xs text-flixer-muted">{{ t('admin.trickplay.hardwareSectionHint') }}</p>
          </div>
          <StatusPill
            v-if="capabilities"
            :tone="capabilities.recommendedHwAccel && capabilities.recommendedHwAccel !== 'none' ? 'good' : 'neutral'"
          >
            {{
              capabilities.recommendedHwAccel && capabilities.recommendedHwAccel !== 'none'
                ? t('admin.trickplay.gpuDetected', { hwAccel: capabilities.recommendedHwAccel.toUpperCase() })
                : t('admin.trickplay.cpuOnlyDetected')
            }}
          </StatusPill>
        </div>

        <div class="grid gap-4 md:grid-cols-2">
          <label class="text-xs font-medium text-flixer-muted">
            {{ t('admin.trickplay.hardwareMode') }}
            <UiSelect v-model="form.hardwareMode" :options="hardwareModeOptions" :disabled="!form.enabled" class="mt-1.5" />
            <span class="mt-1.5 block font-normal leading-5">{{ t('admin.trickplay.hardwareModeHint') }}</span>
          </label>

          <label v-if="form.hardwareMode === 'gpu'" class="text-xs font-medium text-flixer-muted">
            {{ t('admin.transcoding.hardwareAcceleration') }}
            <UiSelect v-model="form.hwAccel" :options="hwOptions" :disabled="!form.enabled" class="mt-1.5" />
            <span v-if="selectedCapability && !selectedCapability.available && selectedCapability.reason" class="mt-1.5 block text-amber-300">
              {{ selectedCapability.reason }}
            </span>
            <span v-else class="mt-1.5 block font-normal leading-5">{{ t('admin.trickplay.hwAccelHint') }}</span>
          </label>
        </div>

        <div v-if="form.hardwareMode === 'gpu' && matchingGpus.length > 0" class="mt-4 border-t border-flixer-border/60 pt-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p class="text-xs font-medium text-flixer-text">{{ t('admin.transcoding.gpuDevicesLabel') }}</p>
              <p class="mt-0.5 text-xs text-flixer-muted">{{ t('admin.transcoding.gpuDevicesHint') }}</p>
            </div>
            <UiButton
              v-if="form.gpuDevices !== null"
              variant="secondary"
              size="xs"
              :disabled="!form.enabled"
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
              :disabled="!form.enabled"
              :aria-checked="isGpuSelected(gpu.id)"
              class="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-xs transition disabled:opacity-60"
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
    </div>
  </AdminSection>
</template>
