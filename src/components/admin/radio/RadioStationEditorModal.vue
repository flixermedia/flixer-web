<script setup lang="ts">
import { ModalContent, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { computed, ref } from 'vue'
import type { MediaLibrary } from '../../../api'
import {
  createAdminRadioStation,
  updateAdminRadioStation,
  uploadAdminRadioStationPoster,
  type RadioStationAdmin,
  type RadioStationUpsertPayload,
} from '../../../api/radio'
import { notify } from '../../../composables/notify'
import AdminToggle from '../AdminToggle.vue'
import UiButton from '../../ui/UiButton.vue'
import UiSelect from '../../ui/UiSelect.vue'

defineOptions({ modalGroup: 'default' })

const props = defineProps<{
  station?: RadioStationAdmin
  musicLibraries: MediaLibrary[]
}>()

const { close, confirm } = useModalContext<boolean>()

const isEdit = Boolean(props.station)
const saving = ref(false)
const uploadingPoster = ref(false)
const posterVersion = ref(0)

const formName = ref(props.station?.name ?? '')
const formDescription = ref(props.station?.description ?? '')
const formEnabled = ref(props.station?.enabled ?? true)
const formMode = ref<'auto' | 'manual'>(props.station?.mode ?? 'auto')
const modeOptions = [
  { value: 'auto', label: 'Automatic (AI-Curated)' },
  { value: 'manual', label: 'Manual (Live RTMP / FlixerDJ)' },
]
const formPauseWhenIdle = ref(props.station?.pauseWhenIdle ?? true)
const formIdleGraceSeconds = ref(props.station?.idleGraceSeconds ?? 15)
const formGenresText = ref(props.station?.genres.join(', ') ?? '')
const formArtistsText = ref(props.station?.artists.join(', ') ?? '')
const formLibraryIds = ref<string[]>([...(props.station?.libraryIds ?? [])])
const formFolderPrefixesText = ref(props.station?.folderPrefixes.join('\n') ?? '')
const formDjEnabled = ref(props.station?.djEnabled ?? true)
const formDjFrequencyTracks = ref(props.station?.djFrequencyTracks ?? 3)
const formDjPersona = ref(props.station?.djPersona ?? 'energetic')
const djPersonaOptions = [
  { value: 'energetic', label: 'Energetic Top-40' },
  { value: 'chill', label: 'Chill Late-Night' },
  { value: 'classic_fm', label: 'Classic FM Presenter' },
  { value: 'custom', label: 'Custom Prompt' },
]
const formDjCustomPrompt = ref(props.station?.djCustomPrompt ?? '')
const formAvoidRepeatArtist = ref(props.station?.avoidRepeatArtist ?? true)
const formGenreRotationMinutes = ref(props.station?.genreRotationMinutes ?? 45)
const formCrossfadeSeconds = ref(props.station?.crossfadeSeconds ?? 4)
const formAudioBitrateKbps = ref(props.station?.audioBitrateKbps ?? 192)

const bitrateOptions = [
  { value: '128', label: '128 kbps' },
  { value: '192', label: '192 kbps' },
  { value: '256', label: '256 kbps' },
  { value: '320', label: '320 kbps' },
]

const bitrateModel = computed({
  get: () => String(formAudioBitrateKbps.value),
  set: (val: string) => {
    formAudioBitrateKbps.value = Number(val) || 192
  },
})

function toggleLibrary(id: string) {
  if (formLibraryIds.value.includes(id)) {
    formLibraryIds.value = formLibraryIds.value.filter((x) => x !== id)
  } else {
    formLibraryIds.value = [...formLibraryIds.value, id]
  }
}

function parseCsv(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

async function saveStation() {
  const name = formName.value.trim()
  if (!name) {
    notify.error('Station name is required')
    return
  }
  saving.value = true
  try {
    const payload: RadioStationUpsertPayload = {
      name,
      description: formDescription.value.trim(),
      enabled: formEnabled.value,
      mode: formMode.value,
      pauseWhenIdle: formPauseWhenIdle.value,
      idleGraceSeconds: Number(formIdleGraceSeconds.value) || 15,
      genres: parseCsv(formGenresText.value),
      artists: parseCsv(formArtistsText.value),
      libraryIds: formLibraryIds.value,
      folderPrefixes: formFolderPrefixesText.value
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      djEnabled: formDjEnabled.value,
      djFrequencyTracks: Number(formDjFrequencyTracks.value) || 3,
      djPersona: formDjPersona.value.trim(),
      djCustomPrompt: formDjCustomPrompt.value.trim(),
      avoidRepeatArtist: formAvoidRepeatArtist.value,
      genreRotationMinutes: Number(formGenreRotationMinutes.value) || 45,
      crossfadeSeconds: Number(formCrossfadeSeconds.value) || 4,
      audioBitrateKbps: Number(formAudioBitrateKbps.value) || 192,
    }
    if (props.station) {
      await updateAdminRadioStation(props.station.id, payload)
      notify.success('Station updated')
    } else {
      await createAdminRadioStation(payload)
      notify.success('Station created')
    }
    confirm(true)
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to save station')
  } finally {
    saving.value = false
  }
}

async function onPosterFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || !props.station) return
  uploadingPoster.value = true
  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(new Error('Failed to read image file'))
      reader.readAsDataURL(file)
    })
    await uploadAdminRadioStationPoster(props.station.id, { dataUrl })
    posterVersion.value += 1
    notify.success('Custom poster uploaded')
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to upload poster')
  } finally {
    uploadingPoster.value = false
    input.value = ''
  }
}

async function resetPoster() {
  if (!props.station) return
  uploadingPoster.value = true
  try {
    await uploadAdminRadioStationPoster(props.station.id, { reset: true })
    posterVersion.value += 1
    notify.success('Reset to generated pastel poster')
  } catch (error) {
    notify.error(error instanceof Error ? error.message : 'Failed to reset poster')
  } finally {
    uploadingPoster.value = false
  }
}
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col !overflow-hidden rounded-xl border border-flixer-border bg-flixer-surface text-flixer-text shadow-2xl shadow-black/60">
      <div class="shrink-0 flex items-center justify-between border-b border-flixer-border/70 px-6 py-4">
        <ModalTitle class="text-lg font-semibold text-flixer-text">
          {{ isEdit ? 'Edit Radio Station' : 'New Radio Station' }}
        </ModalTitle>
        <UiButton variant="ghost" size="icon-sm" icon="lucide:x" aria-label="Close" @click="close()" />
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto px-6 py-5 space-y-6">
        <!-- Identity & Schedule -->
        <section class="space-y-4">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-flixer-muted">Identity &amp; Schedule</h3>
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block min-w-0 text-sm">
              <span class="font-medium text-flixer-text">Station Name</span>
              <input
                v-model="formName"
                type="text"
                placeholder="Late Night Lo-Fi"
                class="mt-1.5 w-full rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text"
              />
            </label>
            <label class="block min-w-0 text-sm">
              <span class="font-medium text-flixer-text">Description / Tagline</span>
              <input
                v-model="formDescription"
                type="text"
                placeholder="Chill beats, ambient electronics, and midnight grooves"
                class="mt-1.5 w-full rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text"
              />
            </label>
          </div>

          <div class="divide-y divide-flixer-border/40 rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4">
            <AdminToggle
              v-model="formEnabled"
              label="Station Enabled"
              description="Visible to listeners on Home, Music, and Search (manual stations appear only when live)."
            />
            <div class="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div class="text-sm font-medium text-flixer-text">Broadcast Mode</div>
                <div class="text-xs text-flixer-muted">
                  Automatic runs 24/7 or on listener demand. Manual only broadcasts when an admin connects via RTMP or FlixerDJ.
                </div>
              </div>
              <UiSelect v-model="formMode" :options="modeOptions" class="sm:w-64" />
            </div>
            <AdminToggle
              v-if="formMode === 'auto'"
              v-model="formPauseWhenIdle"
              label="Pause When No Listeners"
              description="Turn off to keep this station running permanently 24/7."
            />
          </div>

          <label v-if="formPauseWhenIdle" class="block max-w-xs text-sm">
            <span class="font-medium text-flixer-text">Idle Grace Period (seconds)</span>
            <input
              v-model.number="formIdleGraceSeconds"
              type="number"
              min="0"
              max="3600"
              class="mt-1.5 w-full rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text"
            />
          </label>
        </section>

        <!-- Music Selection -->
        <section class="space-y-4 border-t border-flixer-border/50 pt-5">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-flixer-muted">Music Selection</h3>
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block min-w-0 text-sm">
              <span class="font-medium text-flixer-text">Genres (comma-separated, blank = all)</span>
              <input
                v-model="formGenresText"
                type="text"
                placeholder="Rock, Indie, Electronic"
                class="mt-1.5 w-full rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text"
              />
            </label>
            <label class="block min-w-0 text-sm">
              <span class="font-medium text-flixer-text">Artists (comma-separated, blank = all)</span>
              <input
                v-model="formArtistsText"
                type="text"
                placeholder="Daft Punk, Tame Impala"
                class="mt-1.5 w-full rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text"
              />
            </label>
          </div>

          <div v-if="musicLibraries.length" class="space-y-2">
            <p class="text-sm font-medium text-flixer-text">Music Libraries (blank = all libraries)</p>
            <div class="grid gap-2 sm:grid-cols-2">
              <label
                v-for="lib in musicLibraries"
                :key="lib.id"
                class="flex items-center gap-2.5 rounded-lg border border-flixer-border/70 bg-flixer-background/40 px-3 py-2 text-sm text-flixer-text cursor-pointer"
              >
                <input
                  type="checkbox"
                  class="accent-flixer-primary"
                  :checked="formLibraryIds.includes(lib.id)"
                  @change="toggleLibrary(lib.id)"
                />
                <span class="truncate">{{ lib.name }}</span>
              </label>
            </div>
          </div>

          <label class="block text-sm">
            <span class="font-medium text-flixer-text">Folder Prefixes (one per line, optional)</span>
            <textarea
              v-model="formFolderPrefixesText"
              rows="2"
              placeholder="/media/music/chill"
              class="mt-1.5 w-full rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 font-mono text-xs text-flixer-text"
            />
          </label>
        </section>

        <!-- DJ & Audio -->
        <section class="space-y-4 border-t border-flixer-border/50 pt-5">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-flixer-muted">DJ &amp; Audio</h3>
          <div class="divide-y divide-flixer-border/40 rounded-xl border border-flixer-border/70 bg-flixer-background/40 px-4">
            <AdminToggle
              v-model="formDjEnabled"
              label="AI DJ Breaks"
              description="Generate spoken intros, outros, and station transitions."
            />
            <AdminToggle
              v-model="formAvoidRepeatArtist"
              label="Avoid Repeat Artists"
              description="Prevent the same artist from playing back-to-back."
            />
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block min-w-0 text-sm">
              <span class="font-medium text-flixer-text">DJ Frequency (tracks)</span>
              <input
                v-model.number="formDjFrequencyTracks"
                type="number"
                min="1"
                max="20"
                class="mt-1.5 w-full rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text"
              />
            </label>
            <label class="block min-w-0 text-sm">
              <span class="font-medium text-flixer-text">Genre Rotation (minutes)</span>
              <input
                v-model.number="formGenreRotationMinutes"
                type="number"
                min="5"
                max="240"
                class="mt-1.5 w-full rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text"
              />
            </label>
            <label class="block min-w-0 text-sm">
              <span class="font-medium text-flixer-text">Crossfade (seconds)</span>
              <input
                v-model.number="formCrossfadeSeconds"
                type="number"
                min="0"
                max="12"
                step="0.5"
                class="mt-1.5 w-full rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text"
              />
            </label>
            <div class="block min-w-0 text-sm">
              <span class="font-medium text-flixer-text">Audio Bitrate</span>
              <UiSelect v-model="bitrateModel" :options="bitrateOptions" class="mt-1.5 w-full" aria-label="Audio Bitrate" />
            </div>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <div class="block min-w-0 text-sm">
              <span class="font-medium text-flixer-text">DJ Persona</span>
              <UiSelect v-model="formDjPersona" :options="djPersonaOptions" class="mt-1.5 w-full" aria-label="DJ Persona" />
            </div>
            <label class="block min-w-0 text-sm">
              <span class="font-medium text-flixer-text">DJ Custom Prompt Instructions</span>
              <input
                v-model="formDjCustomPrompt"
                type="text"
                placeholder="Keep references focused on 90s indie stories..."
                class="mt-1.5 w-full rounded-lg border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text"
              />
            </label>
          </div>
        </section>

        <!-- Station Poster (edit only) -->
        <section v-if="props.station" class="space-y-3 border-t border-flixer-border/50 pt-5">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-flixer-muted">Station Poster</h3>
          <div class="flex flex-wrap items-center gap-3 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3">
            <img
              :src="`/api/v1/radio/stations/${encodeURIComponent(props.station.id)}/poster?v=${posterVersion}`"
              alt="Station poster"
              class="h-16 w-16 rounded-lg object-cover border border-flixer-border"
            />
            <label class="cursor-pointer rounded-lg border border-flixer-border bg-flixer-surface px-3 py-1.5 text-xs font-medium text-flixer-text hover:bg-flixer-surface-hover">
              <span>{{ uploadingPoster ? 'Uploading...' : 'Upload Custom Image' }}</span>
              <input type="file" accept="image/*" class="hidden" :disabled="uploadingPoster" @change="onPosterFileChange" />
            </label>
            <UiButton variant="secondary" :disabled="uploadingPoster" @click="resetPoster">
              Reset to Pastel Default
            </UiButton>
          </div>
        </section>
      </div>

      <div class="shrink-0 flex justify-end gap-2 border-t border-flixer-border/70 px-6 py-4">
        <UiButton variant="secondary" @click="close()">Cancel</UiButton>
        <UiButton variant="primary" :disabled="saving" @click="saveStation">
          {{ saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Station' }}
        </UiButton>
      </div>
    </ModalContent>
  </ModalRoot>
</template>
