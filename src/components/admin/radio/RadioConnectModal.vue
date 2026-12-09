<script setup lang="ts">
import { ModalContent, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { onMounted, ref } from 'vue'
import {
  getAdminRadioConnectInfo,
  regenerateAdminRadioStreamKey,
  type RadioConnectInfo,
  type RadioStationAdmin,
} from '../../../api/radio'
import { notify } from '../../../composables/notify'
import UiButton from '../../ui/UiButton.vue'

defineOptions({ modalGroup: 'default' })

const props = defineProps<{
  station: RadioStationAdmin
}>()

const { close } = useModalContext<void>()

const loading = ref(true)
const regenerating = ref(false)
const info = ref<RadioConnectInfo | null>(null)

async function load() {
  loading.value = true
  try {
    info.value = await getAdminRadioConnectInfo(props.station.id)
  } catch (err) {
    notify.error(err instanceof Error ? err.message : 'Failed to load RTMP connection details')
  } finally {
    loading.value = false
  }
}

async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text)
    notify.success(`${label} copied`)
  } catch {
    notify.error('Clipboard copy failed')
  }
}

async function regenerateKey() {
  regenerating.value = true
  try {
    await regenerateAdminRadioStreamKey()
    await load()
    notify.success('Global admin stream key regenerated')
  } catch (err) {
    notify.error(err instanceof Error ? err.message : 'Failed to regenerate stream key')
  } finally {
    regenerating.value = false
  }
}

onMounted(load)
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col !overflow-hidden rounded-xl border border-flixer-border bg-flixer-surface text-flixer-text shadow-2xl shadow-black/60">
      <div class="shrink-0 flex items-center justify-between border-b border-flixer-border/70 px-6 py-4">
        <ModalTitle class="text-lg font-semibold text-flixer-text">
          Connect RTMP — {{ station.name }}
        </ModalTitle>
        <UiButton variant="ghost" size="icon-sm" icon="lucide:x" aria-label="Close" @click="close()" />
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <div v-if="loading" class="py-6 text-sm text-flixer-muted">Loading connection details…</div>
        <div v-else-if="info" class="space-y-4">
          <p class="text-xs text-flixer-muted">
            Point OBS, Mixxx, djay Pro, Butt, or ffmpeg to the RTMP server below. Once a connection is established,
            this manual station automatically goes live and appears to listeners.
          </p>

          <div class="space-y-1.5">
            <div class="text-xs font-medium text-flixer-text">RTMP Server URL</div>
            <div class="flex items-center gap-2">
              <input
                readonly
                :value="info.rtmpUrl"
                class="flex-1 rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 font-mono text-xs text-flixer-text"
              />
              <UiButton variant="secondary" @click="copy(info.rtmpUrl, 'RTMP URL')">Copy</UiButton>
            </div>
          </div>

          <div class="space-y-1.5">
            <div class="text-xs font-medium text-flixer-text">Stream Key / Path</div>
            <div class="flex items-center gap-2">
              <input
                readonly
                :value="info.streamPath"
                class="flex-1 rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 font-mono text-xs text-flixer-text"
              />
              <UiButton variant="secondary" @click="copy(info.streamPath, 'Stream Key')">Copy</UiButton>
            </div>
          </div>

          <div class="space-y-1.5">
            <div class="text-xs font-medium text-flixer-text">Full RTMP Address (for ffmpeg / single-field apps)</div>
            <div class="flex items-center gap-2">
              <input
                readonly
                :value="info.fullRtmpUrl"
                class="flex-1 rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 font-mono text-xs text-flixer-text"
              />
              <UiButton variant="secondary" @click="copy(info.fullRtmpUrl, 'Full RTMP Address')">Copy</UiButton>
            </div>
          </div>

          <div class="flex items-center justify-between border-t border-flixer-border/50 pt-4">
            <UiButton variant="secondary" :disabled="regenerating" @click="regenerateKey">
              {{ regenerating ? 'Regenerating…' : 'Regenerate Global Key' }}
            </UiButton>
            <UiButton variant="primary" @click="close()">Done</UiButton>
          </div>
        </div>
        <div v-else class="flex flex-col items-start gap-3 py-4 text-sm text-flixer-muted">
          <p>Could not load RTMP connection details.</p>
          <UiButton variant="secondary" @click="load">Retry</UiButton>
        </div>
      </div>
    </ModalContent>
  </ModalRoot>
</template>
