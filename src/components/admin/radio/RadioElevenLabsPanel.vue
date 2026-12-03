<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listSettings, updateSetting } from '../../../api'
import { listAiTtsVoices, listElevenLabsVoices, testAiTtsVoice, testElevenLabsVoice, type AiTtsVoice, type ElevenLabsVoice } from '../../../api/radio'
import { notify } from '../../../composables/notify'
import AdminSection from '../AdminSection.vue'
import AdminToggle from '../AdminToggle.vue'
import UiButton from '../../ui/UiButton.vue'
import UiSelect from '../../ui/UiSelect.vue'

const { t } = useI18n()

const SECRET_MASK = '********'

const loading = ref(true)
const saving = ref(false)
const loadingVoices = ref(false)
const testingVoice = ref(false)

const ttsProvider = ref<'elevenlabs' | 'flixer_ai'>('elevenlabs')
const aiVoiceId = ref('en_US-lessac-medium')
const aiVoices = ref<AiTtsVoice[]>([])

const apiKey = ref('')
const voiceId = ref('')
const modelId = ref('eleven_flash_v2_5')
const stability = ref(0.5)
const similarityBoost = ref(0.75)
const voiceSpeed = ref(1.0)
const reuseGeneric = ref(true)

const ttsProviderOptions = [
  { value: 'flixer_ai', label: 'Flixer AI (In-House Lightweight Piper ONNX — Free, Offline)' },
  { value: 'elevenlabs', label: 'ElevenLabs API' },
]

const aiVoiceOptions = computed(() =>
  aiVoices.value.length
    ? aiVoices.value.map((v) => ({
        value: v.voiceId,
        label: `${v.name} ${v.downloaded ? '(Downloaded)' : '(Downloads on first use ~63 MB)'}`,
      }))
    : [{ value: 'en_US-lessac-medium', label: 'Lessac (US English — Radio Clear)' }],
)

const elevenLabsModelOptions = [
  { value: 'eleven_flash_v2_5', label: 'Eleven Flash v2.5 (Fast & Low Cost)' },
  { value: 'eleven_turbo_v2_5', label: 'Eleven Turbo v2.5' },
  { value: 'eleven_multilingual_v2', label: 'Eleven Multilingual v2' },
]

const elevenLabsVoiceOptions = computed(() =>
  voices.value.map((v) => ({
    value: v.voiceId,
    label: `${v.name} (${v.category}) — ${v.voiceId}`,
  })),
)
const voices = ref<ElevenLabsVoice[]>([])
const testPhrase = ref("You're listening to Flixer Radio! Don't go anywhere!")

onMounted(async () => {
  try {
    const [settings, loadedAiVoices] = await Promise.all([
      listSettings(),
      listAiTtsVoices().catch(() => [] as AiTtsVoice[]),
    ])
    aiVoices.value = loadedAiVoices
    const map = new Map(settings.map((s) => [s.key, s.value]))
    ttsProvider.value = map.get('radio_tts_provider') === 'flixer_ai' ? 'flixer_ai' : 'elevenlabs'
    if (typeof map.get('radio_ai_voice_id') === 'string') aiVoiceId.value = map.get('radio_ai_voice_id') as string
    if (typeof map.get('radio_elevenlabs_api_key') === 'string') apiKey.value = map.get('radio_elevenlabs_api_key') as string
    if (typeof map.get('radio_elevenlabs_voice_id') === 'string') voiceId.value = map.get('radio_elevenlabs_voice_id') as string
    if (typeof map.get('radio_elevenlabs_model_id') === 'string') modelId.value = map.get('radio_elevenlabs_model_id') as string
    if (typeof map.get('radio_elevenlabs_stability') === 'number') stability.value = map.get('radio_elevenlabs_stability') as number
    if (typeof map.get('radio_elevenlabs_similarity_boost') === 'number') similarityBoost.value = map.get('radio_elevenlabs_similarity_boost') as number
    if (typeof map.get('radio_dj_voice_speed') === 'number') voiceSpeed.value = map.get('radio_dj_voice_speed') as number
    reuseGeneric.value = map.get('radio_cache_reuse_generic_phrases') !== false
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to load ElevenLabs settings')
  } finally {
    loading.value = false
  }
})

async function saveAll() {
  saving.value = true
  try {
    const updates: Promise<unknown>[] = [
      updateSetting('radio_tts_provider', ttsProvider.value),
      updateSetting('radio_ai_voice_id', aiVoiceId.value),
      updateSetting('radio_elevenlabs_voice_id', voiceId.value.trim()),
      updateSetting('radio_elevenlabs_model_id', modelId.value),
      updateSetting('radio_elevenlabs_stability', Number(stability.value)),
      updateSetting('radio_elevenlabs_similarity_boost', Number(similarityBoost.value)),
      updateSetting('radio_dj_voice_speed', Number(voiceSpeed.value)),
      updateSetting('radio_cache_reuse_generic_phrases', reuseGeneric.value),
    ]
    if (apiKey.value && apiKey.value !== SECRET_MASK) {
      updates.push(updateSetting('radio_elevenlabs_api_key', apiKey.value.trim()))
    }
    await Promise.all(updates)
    notify.success('ElevenLabs settings saved.')
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to save ElevenLabs settings')
  } finally {
    saving.value = false
  }
}

async function fetchVoices() {
  loadingVoices.value = true
  try {
    await saveAll()
    voices.value = await listElevenLabsVoices()
    notify.success(`Loaded ${voices.value.length} ElevenLabs voices.`)
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to load voices')
  } finally {
    loadingVoices.value = false
  }
}

async function playTestVoice() {
  testingVoice.value = true
  try {
    await saveAll()
    const blob = ttsProvider.value === 'flixer_ai'
      ? await testAiTtsVoice({ text: testPhrase.value, voiceId: aiVoiceId.value, voiceSpeed: voiceSpeed.value })
      : await testElevenLabsVoice({ text: testPhrase.value, voiceId: voiceId.value, modelId: modelId.value, voiceSpeed: voiceSpeed.value })
    const url = URL.createObjectURL(blob)
    const audio = new Audio(url)
    audio.onended = () => URL.revokeObjectURL(url)
    await audio.play()
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to synthesize test voice')
  } finally {
    testingVoice.value = false
  }
}
</script>

<template>
  <AdminSection :title="t('admin.radio.voice.title')" :description="t('admin.radio.voice.description')" icon="lucide:mic">
    <template #actions>
      <UiButton :disabled="loading || saving" @click="saveAll">{{ saving ? 'Saving...' : 'Save Settings' }}</UiButton>
    </template>

    <div class="space-y-5">
      <div class="space-y-1.5 text-sm">
        <span class="font-medium text-flixer-text">DJ Voice Provider</span>
        <UiSelect v-model="ttsProvider" :options="ttsProviderOptions" :disabled="loading" aria-label="DJ Voice Provider" />
      </div>

      <div v-if="ttsProvider === 'flixer_ai'" class="space-y-3 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
        <div class="space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">In-House Piper Voice</span>
          <UiSelect v-model="aiVoiceId" :options="aiVoiceOptions" :disabled="loading" aria-label="In-House Piper Voice" />
        </div>
        <p class="text-xs text-flixer-muted">Runs locally on CPU inside flixer-ai with Piper VITS ONNX and caches MP3 clips just like ElevenLabs.</p>
      </div>

      <template v-else>
        <div class="grid gap-4 sm:grid-cols-2">
        <label class="space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">ElevenLabs API Key</span>
          <input v-model="apiKey" type="password" autocomplete="off" class="w-full rounded-lg border border-flixer-border bg-flixer-surface px-3 py-2 text-sm text-flixer-text" placeholder="sk_..." :disabled="loading" />
        </label>
        <div class="space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">TTS Model</span>
          <UiSelect v-model="modelId" :options="elevenLabsModelOptions" :disabled="loading" aria-label="TTS Model" />
        </div>
      </div>

      <div class="space-y-3">
        <div class="flex flex-wrap items-end gap-3">
          <label class="min-w-[240px] flex-1 space-y-1.5 text-sm">
            <span class="font-medium text-flixer-text">Voice ID</span>
            <input v-model="voiceId" type="text" class="w-full rounded-lg border border-flixer-border bg-flixer-surface px-3 py-2 text-sm text-flixer-text" placeholder="Enter or paste ElevenLabs Voice ID" :disabled="loading" />
          </label>
          <UiButton variant="secondary" :disabled="loading || loadingVoices" @click="fetchVoices">
            {{ loadingVoices ? 'Loading...' : 'Load Voices' }}
          </UiButton>
        </div>
        <div v-if="voices.length" class="space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">Or pick from your ElevenLabs Voices</span>
          <UiSelect v-model="voiceId" :options="elevenLabsVoiceOptions" placeholder="Select a voice..." aria-label="ElevenLabs Voices" />
        </div>
      </div>

      </template>

      <div class="grid gap-4 sm:grid-cols-3">
        <label v-if="ttsProvider === 'elevenlabs'" class="space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">Stability ({{ stability.toFixed(2) }})</span>
          <input v-model.number="stability" type="range" min="0" max="1" step="0.05" class="w-full accent-flixer-primary" :disabled="loading" />
        </label>
        <label v-if="ttsProvider === 'elevenlabs'" class="space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">Similarity Boost ({{ similarityBoost.toFixed(2) }})</span>
          <input v-model.number="similarityBoost" type="range" min="0" max="1" step="0.05" class="w-full accent-flixer-primary" :disabled="loading" />
        </label>
        <label class="space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">DJ Voice Speed ({{ voiceSpeed.toFixed(2) }}x)</span>
          <input v-model.number="voiceSpeed" type="range" min="0.7" max="1.5" step="0.05" class="w-full accent-flixer-primary" :disabled="loading" />
          <span class="block text-xs text-flixer-muted">Adjusted locally via ffmpeg (0 extra tokens)</span>
        </label>
      </div>

      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4">
        <AdminToggle v-model="reuseGeneric" :disabled="loading || saving" label="Reuse Cached Generic Phrases" description="Automatically reuse cached station openers, closers, and transition bridges to minimize ElevenLabs API usage." />
      </div>

      <div class="flex flex-wrap items-end gap-3 rounded-xl border border-flixer-border/60 bg-flixer-background/30 p-3">
        <label class="min-w-[240px] flex-1 space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">Test Voice Phrase</span>
          <input v-model="testPhrase" type="text" class="w-full rounded-lg border border-flixer-border bg-flixer-surface px-3 py-2 text-sm text-flixer-text" />
        </label>
        <UiButton variant="secondary" :disabled="testingVoice" @click="playTestVoice">
          {{ testingVoice ? 'Synthesizing...' : 'Test Voice' }}
        </UiButton>
      </div>
    </div>
  </AdminSection>
</template>
