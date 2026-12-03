<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminOverview, StreamSessionList, StreamerGpuDevice, StreamerGpuStatus, StreamerWithGpu } from '../../../api'
import { useLiveTopic } from '../../../composables/useLive'
import AdminSection from '../AdminSection.vue'

const HISTORY_LIMIT = 24

const props = defineProps<{ overview: AdminOverview }>()
const { t } = useI18n()

const liveStreams = useLiveTopic<StreamSessionList & { gpu?: StreamerGpuStatus }>('streams')
const historyByIndex = ref<Record<number, number[]>>({})

const streamer = computed(() => props.overview.server.streamer as StreamerWithGpu)
const gpu = computed<StreamerGpuStatus | undefined>(() => liveStreams.data.value?.gpu ?? streamer.value.gpu)

function primaryLoad(device: StreamerGpuDevice): number | null {
  const value = device.utilizationPct ?? device.encoderPct
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : null
}

watch(
  gpu,
  (status) => {
    if (!status?.available || !status.devices?.length) return
    const next = { ...historyByIndex.value }
    for (const device of status.devices) {
      const value = primaryLoad(device)
      if (value === null) continue
      const existing = next[device.index] ?? []
      next[device.index] = [...existing, value].slice(-HISTORY_LIMIT)
    }
    historyByIndex.value = next
  },
  { immediate: true },
)

function sparklinePoints(index: number): string {
  const samples = historyByIndex.value[index] ?? []
  if (samples.length < 2) return ''
  const width = 100
  const height = 28
  return samples
    .map((val, i) => {
      const x = (i / (samples.length - 1)) * width
      const y = height - (val / 100) * (height - 4) - 2
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

function sparklineArea(index: number): string {
  const points = sparklinePoints(index)
  if (!points) return ''
  return `0,28 ${points} 100,28`
}

function formatMemoryMb(used?: number, total?: number): string {
  if (typeof used !== 'number' || typeof total !== 'number' || total <= 0) return ''
  if (total >= 1024) {
    return `${(used / 1024).toFixed(1)} / ${(total / 1024).toFixed(1)} GB`
  }
  return `${Math.round(used)} / ${Math.round(total)} MB`
}
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.gpu')" icon="lucide:gpu" class="h-full">
    <p v-if="!streamer.reachable" class="text-xs text-red-200">{{ t('admin.dashboard.offline') }}</p>
    <p v-else-if="!gpu || !gpu.enabled || gpu.hwAccel === 'none'" class="text-xs text-flixer-muted">{{ t('admin.dashboard.gpuDisabled') }}</p>
    <div v-else-if="!gpu.available || gpu.devices.length === 0" class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 p-3">
      <div class="flex items-center justify-between gap-2">
        <span class="rounded bg-flixer-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-flixer-accent">{{ gpu.hwAccel }}</span>
        <span class="font-mono text-xs text-flixer-muted">{{ streamer.activeTranscodes }} / {{ streamer.maxTranscodes || '∞' }}</span>
      </div>
      <p class="mt-2 text-xs text-flixer-muted">{{ gpu.reason || t('admin.dashboard.gpuUnavailable') }}</p>
    </div>
    <div v-else class="flex flex-col gap-2.5 overflow-y-auto pr-0.5">
      <div v-for="device in gpu.devices" :key="device.index" class="rounded-lg border border-flixer-border/60 bg-flixer-background/40 p-3">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0 flex items-center gap-1.5">
            <span class="truncate text-xs font-medium text-flixer-text" :title="device.name">{{ device.name }}</span>
            <span class="shrink-0 rounded bg-flixer-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-flixer-accent">{{ gpu.hwAccel }}</span>
          </div>
          <span v-if="typeof device.temperatureC === 'number'" class="shrink-0 font-mono text-[11px] tabular-nums text-flixer-muted">{{ Math.round(device.temperatureC) }}°C</span>
        </div>

        <div class="mt-2 flex items-end justify-between gap-3">
          <p class="font-mono text-2xl font-semibold tabular-nums text-flixer-text">
            {{ primaryLoad(device) ?? '—' }}<span v-if="primaryLoad(device) !== null" class="text-sm font-normal text-flixer-muted">%</span>
          </p>
          <svg v-if="sparklinePoints(device.index)" viewBox="0 0 100 28" class="h-7 w-24 shrink-0 overflow-visible" aria-hidden="true">
            <polygon :points="sparklineArea(device.index)" class="fill-flixer-cyan/15" />
            <polyline :points="sparklinePoints(device.index)" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" class="text-flixer-cyan" />
          </svg>
        </div>

        <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" :aria-valuenow="primaryLoad(device) ?? 0" aria-valuemin="0" aria-valuemax="100">
          <div class="h-full rounded-full bg-linear-to-r from-flixer-primary to-flixer-cyan transition-all duration-300" :style="{ width: `${primaryLoad(device) ?? 0}%` }"></div>
        </div>

        <div v-if="typeof device.encoderPct === 'number' || typeof device.decoderPct === 'number' || formatMemoryMb(device.memoryUsedMb, device.memoryTotalMb)" class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-flixer-muted">
          <span v-if="typeof device.encoderPct === 'number'" class="font-mono tabular-nums">{{ t('admin.dashboard.gpuEncoder') }} {{ Math.round(device.encoderPct) }}%</span>
          <span v-if="typeof device.decoderPct === 'number'" class="font-mono tabular-nums">{{ t('admin.dashboard.gpuDecoder') }} {{ Math.round(device.decoderPct) }}%</span>
          <span v-if="formatMemoryMb(device.memoryUsedMb, device.memoryTotalMb)" class="font-mono tabular-nums">{{ t('admin.dashboard.gpuMemory') }} {{ formatMemoryMb(device.memoryUsedMb, device.memoryTotalMb) }}</span>
        </div>
      </div>
    </div>
  </AdminSection>
</template>
