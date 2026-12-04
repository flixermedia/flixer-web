<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listSettings, updateSetting } from '../../../api'
import { notify } from '../../../composables/notify'
import AdminSection from '../AdminSection.vue'
import AdminToggle from '../AdminToggle.vue'
import UiButton from '../../ui/UiButton.vue'

const { t } = useI18n()

const DEFAULT_DJ_SYSTEM_PROMPT = `You are an experienced, natural radio DJ broadcasting on Flixer Radio. Write a short, conversational, authentic spoken link connecting the previous track to the upcoming track (15-30 seconds when spoken). Sound warm, confident, and effortless — never scripted, robotic, or promotional.
STRICT RULES:
1) NEVER invent facts, release dates, chart positions, or historical details not provided.
2) NEVER use generic clichés like 'keeping the energy high all day long', 'a track that needs no introduction', 'more great music is on the way', 'stay tuned', or 'enjoy!'.
3) NEVER mention the station name more than once, and leave stationOpener/stationCloser null unless requested.
4) Leave bridge null if there is no natural musical connection.
5) NEVER repeat the sentence structure, opening words, bridge phrasing, or intro/outro pattern used in the previous DJ link. Vary your phrasing completely every time.
6) No markdown, asterisks, quotes, or stage directions.`

const loading = ref(true)
const saving = ref(false)
const djSystemPrompt = ref('')
const djTemperature = ref(0.75)
const djMaxTokens = ref(180)
const djStationMentionChance = ref(0.3)
const djUseLlm = ref(true)
const duckingVolume = ref(0.18)
const djVoiceVolume = ref(1.0)

onMounted(async () => {
  try {
    const settings = await listSettings()
    const map = new Map(settings.map((s) => [s.key, s.value]))
    if (typeof map.get('radio_dj_system_prompt') === 'string') djSystemPrompt.value = map.get('radio_dj_system_prompt') as string
    if (typeof map.get('radio_dj_temperature') === 'number') djTemperature.value = map.get('radio_dj_temperature') as number
    if (typeof map.get('radio_dj_max_tokens') === 'number') djMaxTokens.value = map.get('radio_dj_max_tokens') as number
    if (typeof map.get('radio_dj_station_mention_chance') === 'number') djStationMentionChance.value = map.get('radio_dj_station_mention_chance') as number
    djUseLlm.value = map.get('radio_dj_use_llm') !== false
    if (typeof map.get('radio_ducking_volume') === 'number') duckingVolume.value = map.get('radio_ducking_volume') as number
    if (typeof map.get('radio_dj_voice_volume') === 'number') djVoiceVolume.value = map.get('radio_dj_voice_volume') as number
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to load AI & DJ settings')
  } finally {
    loading.value = false
  }
})

async function saveAll() {
  saving.value = true
  try {
    await Promise.all([
      updateSetting('radio_dj_system_prompt', djSystemPrompt.value.trim()),
      updateSetting('radio_dj_temperature', Math.max(0.1, Math.min(1.5, Number(djTemperature.value) || 0.75))),
      updateSetting('radio_dj_max_tokens', Math.max(60, Math.min(400, Math.round(Number(djMaxTokens.value) || 180)))),
      updateSetting('radio_dj_station_mention_chance', Math.max(0, Math.min(1, Number(djStationMentionChance.value) || 0))),
      updateSetting('radio_dj_use_llm', djUseLlm.value),
      updateSetting('radio_ducking_volume', Math.max(0.05, Math.min(0.8, Number(duckingVolume.value) || 0.18))),
      updateSetting('radio_dj_voice_volume', Math.max(0.1, Math.min(2.0, Number(djVoiceVolume.value) || 1.0))),
    ])
    notify.success('Flixer Radio AI & DJ settings saved.')
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to save AI & DJ settings')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AdminSection :title="t('admin.radio.ai.title')" :description="t('admin.radio.ai.description')" icon="lucide:sparkles">
    <template #actions>
      <UiButton :disabled="loading || saving" @click="saveAll">{{ saving ? 'Saving...' : 'Save Settings' }}</UiButton>
    </template>

    <div class="space-y-5">
      <div class="divide-y divide-flixer-border/40 rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4">
        <AdminToggle v-model="djUseLlm" :disabled="loading || saving" label="Use Lightweight Local LLM in flixer-ai" description="Uses SmolLM2-360M-Instruct in flixer-ai when available, falling back to structured templates." />
      </div>

      <div class="space-y-2 text-sm">
        <div class="flex items-center justify-between gap-2">
          <span class="font-medium text-flixer-text">Global DJ System Prompt (leave blank for built-in Flixer Radio presenter prompt)</span>
          <div class="flex gap-2">
            <button type="button" class="text-xs text-flixer-primary hover:underline" @click="djSystemPrompt = DEFAULT_DJ_SYSTEM_PROMPT">Load Default</button>
            <button v-if="djSystemPrompt" type="button" class="text-xs text-flixer-muted hover:underline" @click="djSystemPrompt = ''">Clear</button>
          </div>
        </div>
        <textarea v-model="djSystemPrompt" rows="5" class="w-full rounded-lg border border-flixer-border bg-flixer-surface px-3 py-2 font-mono text-xs text-flixer-text" placeholder="Using built-in Flixer Radio presenter prompt..." :disabled="loading" />
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <label class="space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">DJ Creativity / Temperature ({{ djTemperature.toFixed(2) }})</span>
          <input v-model.number="djTemperature" type="range" min="0.1" max="1.5" step="0.05" class="w-full accent-flixer-primary" :disabled="loading" />
        </label>
        <label class="space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">Station Name Mention Chance ({{ Math.round(djStationMentionChance * 100) }}%)</span>
          <input v-model.number="djStationMentionChance" type="range" min="0" max="1" step="0.05" class="w-full accent-flixer-primary" :disabled="loading" />
        </label>
        <label class="space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">Max DJ Link Length (tokens)</span>
          <input v-model.number="djMaxTokens" type="number" min="60" max="400" step="10" class="w-full rounded-lg border border-flixer-border bg-flixer-surface px-3 py-2 text-sm text-flixer-text" :disabled="loading" />
        </label>
        <label class="space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">Music Ducking Volume While DJ Speaks ({{ Math.round(duckingVolume * 100) }}%)</span>
          <input v-model.number="duckingVolume" type="range" min="0.05" max="0.60" step="0.01" class="w-full accent-flixer-primary" :disabled="loading" />
        </label>
        <label class="space-y-1.5 text-sm">
          <span class="font-medium text-flixer-text">DJ Voice Volume ({{ Math.round(djVoiceVolume * 100) }}%)</span>
          <input v-model.number="djVoiceVolume" type="range" min="0.10" max="2.00" step="0.05" class="w-full accent-flixer-primary" :disabled="loading" />
        </label>
      </div>
    </div>
  </AdminSection>
</template>
