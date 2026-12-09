<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { listSettings, updateSetting } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'

const router = useRouter()

const loading = ref(true)
const saving = ref(false)

const enabled = ref(true)
const allowNonAdmins = ref(false)
const allowMicrophone = ref(true)
const allowMidi = ref(true)
const allowSampler = ref(true)
const allowDemoSynth = ref(true)

const defaultViewMode = ref<'pro' | 'vinyl'>('pro')
const defaultCrossfaderCurve = ref<'equal-power' | 'linear' | 'cut'>('equal-power')
const defaultQuantize = ref(true)
const defaultKeyLock = ref(true)
const broadcastBitrateKbps = ref<string>('192')

const viewModeOptions = [
  { value: 'pro', label: 'Pro (2-Deck + Waveforms)' },
  { value: 'vinyl', label: 'Classic Turntables' },
]

const crossfaderCurveOptions = [
  { value: 'equal-power', label: 'Equal Power (Smooth Blend)' },
  { value: 'linear', label: 'Linear' },
  { value: 'cut', label: 'Cut (Scratch / Sharp)' },
]

const bitrateOptions = [
  { value: '128', label: '128 kbps' },
  { value: '192', label: '192 kbps (Recommended)' },
  { value: '256', label: '256 kbps' },
  { value: '320', label: '320 kbps (High)' },
]

function asBool(val: unknown, fallback: boolean): boolean {
  if (typeof val === 'boolean') return val
  if (val === 'true') return true
  if (val === 'false') return false
  return fallback
}

onMounted(async () => {
  const [error, settings] = await catchError(listSettings())
  loading.value = false
  if (error) {
    notify.error(describeRequestError(error, 'Failed to load FlixerDJ settings'))
    return
  }
  const get = (key: string) => settings.find((s) => s.key === key)?.value
  enabled.value = asBool(get('flixerdj_enabled'), true)
  allowNonAdmins.value = asBool(get('flixerdj_allow_non_admins'), false)
  allowMicrophone.value = asBool(get('flixerdj_allow_microphone'), true)
  allowMidi.value = asBool(get('flixerdj_allow_midi'), true)
  allowSampler.value = asBool(get('flixerdj_allow_sampler'), true)
  allowDemoSynth.value = asBool(get('flixerdj_allow_demo_synth'), true)
  defaultViewMode.value = get('flixerdj_default_view_mode') === 'vinyl' ? 'vinyl' : 'pro'
  const curve = get('flixerdj_default_crossfader_curve')
  defaultCrossfaderCurve.value = curve === 'linear' || curve === 'cut' ? curve : 'equal-power'
  defaultQuantize.value = asBool(get('flixerdj_default_quantize'), true)
  defaultKeyLock.value = asBool(get('flixerdj_default_key_lock'), true)
  const br = Number(get('flixerdj_broadcast_bitrate_kbps'))
  broadcastBitrateKbps.value = String(Number.isFinite(br) && br >= 64 && br <= 320 ? br : 192)
})

async function saveToggle(key: string, apply: (v: boolean) => void, value: boolean) {
  if (saving.value) return
  saving.value = true
  const [error] = await catchError(updateSetting(key, value))
  saving.value = false
  if (error) {
    notify.error(describeRequestError(error, 'Failed to save FlixerDJ setting'))
    return
  }
  apply(value)
}

async function savePreferences() {
  if (saving.value) return
  saving.value = true
  const [error] = await catchError(
    Promise.all([
      updateSetting('flixerdj_default_view_mode', defaultViewMode.value),
      updateSetting('flixerdj_default_crossfader_curve', defaultCrossfaderCurve.value),
      updateSetting('flixerdj_default_quantize', defaultQuantize.value),
      updateSetting('flixerdj_default_key_lock', defaultKeyLock.value),
      updateSetting('flixerdj_broadcast_bitrate_kbps', Number(broadcastBitrateKbps.value)),
    ]),
  )
  saving.value = false
  if (error) {
    notify.error(describeRequestError(error, 'Failed to save FlixerDJ preferences'))
    return
  }
  notify.success('FlixerDJ preferences saved')
}

function launchStudio() {
  const resolved = router.resolve({ name: 'flixer-dj-studio' })
  window.open(resolved.href, '_blank', 'noopener')
}
</script>

<template>
  <div class="space-y-6">
    <AdminSection
      title="FlixerDJ Access & Permissions"
      description="Control who can launch the in-browser FlixerDJ studio and mix music libraries or playlists."
    >
      <template #actions>
        <UiButton variant="secondary" @click="launchStudio">Open FlixerDJ Studio</UiButton>
      </template>

      <div v-if="loading" class="py-4 text-sm text-flixer-muted">Loading FlixerDJ settings…</div>
      <div v-else class="divide-y divide-flixer-border/40">
        <AdminToggle
          :model-value="enabled"
          :disabled="saving"
          label="Enable FlixerDJ"
          description="Master switch for the FlixerDJ studio across Flixer."
          @update:model-value="(v) => saveToggle('flixerdj_enabled', (x) => (enabled = x), v)"
        />
        <AdminToggle
          :model-value="allowNonAdmins"
          :disabled="saving || !enabled"
          label="Allow Non-Admin Users to Use FlixerDJ"
          description="Adds a Flixer DJ button on playlists, albums, artists, and the Music browser for regular users. Live radio broadcasting (Go Live) remains hidden and restricted to admins."
          @update:model-value="(v) => saveToggle('flixerdj_allow_non_admins', (x) => (allowNonAdmins = x), v)"
        />
      </div>
    </AdminSection>

    <AdminSection
      title="Studio Capabilities"
      description="Choose which interactive hardware and audio modules are available inside FlixerDJ."
    >
      <div v-if="!loading" class="divide-y divide-flixer-border/40">
        <AdminToggle
          :model-value="allowMicrophone"
          :disabled="saving"
          label="Allow Microphone Input"
          description="Enable the live microphone toggle and talk-over routing in the mixer."
          @update:model-value="(v) => saveToggle('flixerdj_allow_microphone', (x) => (allowMicrophone = x), v)"
        />
        <AdminToggle
          :model-value="allowMidi"
          :disabled="saving"
          label="Allow Web MIDI Controllers"
          description="Allow connecting hardware DJ controllers via Web MIDI and using MIDI Learn."
          @update:model-value="(v) => saveToggle('flixerdj_allow_midi', (x) => (allowMidi = x), v)"
        />
        <AdminToggle
          :model-value="allowSampler"
          :disabled="saving"
          label="Allow 8-Pad Sampler"
          description="Show the Sampler deck strip with instant one-shot sound pads."
          @update:model-value="(v) => saveToggle('flixerdj_allow_sampler', (x) => (allowSampler = x), v)"
        />
        <AdminToggle
          :model-value="allowDemoSynth"
          :disabled="saving"
          label="Allow Built-in Demo Tracks"
          description="Allow loading built-in synthesized demo tracks when testing without a library."
          @update:model-value="(v) => saveToggle('flixerdj_allow_demo_synth', (x) => (allowDemoSynth = x), v)"
        />
      </div>
    </AdminSection>

    <AdminSection
      title="Default Deck & Mixer Settings"
      description="Configure the default layout, tempo lock, crossfader curve, and broadcast audio bitrate."
    >
      <div v-if="!loading" class="space-y-5">
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label class="block text-sm">
            <span class="font-medium text-flixer-text">Default Deck Layout</span>
            <UiSelect v-model="defaultViewMode" :options="viewModeOptions" class="mt-1.5" />
          </label>
          <label class="block text-sm">
            <span class="font-medium text-flixer-text">Default Crossfader Curve</span>
            <UiSelect v-model="defaultCrossfaderCurve" :options="crossfaderCurveOptions" class="mt-1.5" />
          </label>
          <label class="block text-sm">
            <span class="font-medium text-flixer-text">Admin Live Broadcast Bitrate</span>
            <UiSelect v-model="broadcastBitrateKbps" :options="bitrateOptions" class="mt-1.5" />
          </label>
        </div>

        <div class="divide-y divide-flixer-border/40 rounded-xl border border-flixer-border/60 bg-flixer-background/40 px-4">
          <AdminToggle
            v-model="defaultQuantize"
            label="Beat-Quantized Loops & Sync"
            description="Snap loop in/out points and sync alignment to detected beat markers."
          />
          <AdminToggle
            v-model="defaultKeyLock"
            label="Key Lock Enabled by Default"
            description="Preserve musical key when adjusting deck tempo/pitch."
          />
        </div>

        <div class="flex justify-end">
          <UiButton variant="primary" :disabled="saving" @click="savePreferences">
            {{ saving ? 'Saving…' : 'Save Preferences' }}
          </UiButton>
        </div>
      </div>
    </AdminSection>
  </div>
</template>
