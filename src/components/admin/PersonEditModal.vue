<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { Input } from '@ui-sdk/vue/input'
import { Textarea } from '@ui-sdk/vue/textarea'
import { computed, ref } from 'vue'
import {
  applyPersonFlixerDb,
  deletePersonImage,
  lookupPersonFlixerDb,
  refreshPersonProfile,
  updatePersonProfile,
  uploadPersonImage,
  type PersonCredits,
  type PersonFlixerDbMatch,
} from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import PersonAvatar from '../ui/PersonAvatar.vue'
import UiButton from '../ui/UiButton.vue'
import UiFileTrigger from '../ui/UiFileTrigger.vue'
import StatusPill from './StatusPill.vue'

type ModalTab = 'details' | 'providers' | 'images' | 'flixerdb' | 'provider'

const props = defineProps<{
  personId: string
  name: string
  hasImage: boolean
  profile: (PersonCredits['profile'] & { image?: string | null }) | null
}>()

defineOptions({ modalGroup: 'default' })

const { confirm, close } = useModalContext<boolean>()

const inputClass =
  'rounded border border-flixer-border bg-flixer-background px-3 py-1.5 text-sm text-flixer-text placeholder:text-flixer-muted/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-50'

function extractFlixerDbId(url?: string | null, src?: string | null): string {
  if (!url) return ''
  if (src && src.toLowerCase() !== 'flixerdb' && !url.includes('db.flixer.dev')) return ''
  const match = /db\.flixer\.dev\/(?:title|items)\/([^/?#]+)/i.exec(url)
  return match?.[1] ? decodeURIComponent(match[1]) : ''
}

const initialFlixerDbId =
  props.profile?.providerIds?.flixer?.trim() ||
  extractFlixerDbId(props.profile?.sourceUrl, props.profile?.source)

const activeTab = ref<ModalTab>('details')
const description = ref(props.profile?.description ?? '')
const biography = ref(props.profile?.biography ?? '')
const image = ref(props.profile?.image?.startsWith('local:') ? '' : (props.profile?.image ?? ''))
const hasLocalImage = ref(Boolean(props.profile?.image?.startsWith('local:')))
const currentHasImage = ref(props.hasImage)
const imageVersion = ref(0)
const source = ref(props.profile?.source ?? '')
const sourceUrl = ref(props.profile?.sourceUrl ?? '')
const saving = ref(false)
const refreshing = ref(false)
const uploadingImage = ref(false)
const deletingImage = ref(false)
const flixerDbQueryName = ref(props.name)
const flixerDbQueryId = ref(initialFlixerDbId)
const flixerDbBusy = ref(false)
const flixerDbPreview = ref<PersonFlixerDbMatch | null>(null)
const flixerDbError = ref('')

const tabs = computed<Array<{ id: ModalTab; label: string }>>(() => [
  { id: 'details', label: 'Details' },
  { id: 'providers', label: 'Provider IDs' },
  { id: 'images', label: 'Images' },
  { id: 'flixerdb', label: 'FlixerDB' },
  { id: 'provider', label: 'Metadata Provider' },
])

function applyProfileState(res: { profile: PersonCredits['profile']; hasImage: boolean }) {
  const p = res.profile as (PersonCredits['profile'] & { image?: string | null }) | null
  description.value = p?.description ?? ''
  biography.value = p?.biography ?? ''
  hasLocalImage.value = Boolean(p?.image?.startsWith('local:'))
  image.value = hasLocalImage.value ? '' : (p?.image ?? '')
  source.value = p?.source ?? ''
  sourceUrl.value = p?.sourceUrl ?? ''
  const nextFlixerId = p?.providerIds?.flixer?.trim() || extractFlixerDbId(p?.sourceUrl, p?.source)
  if (nextFlixerId) flixerDbQueryId.value = nextFlixerId
  currentHasImage.value = res.hasImage
  imageVersion.value += 1
}

async function save() {
  saving.value = true
  try {
    const enteredFlixerId = flixerDbQueryId.value.trim()
    const shouldApplyFlixerDb = Boolean(
      flixerDbPreview.value || (enteredFlixerId && enteredFlixerId !== initialFlixerDbId),
    )
    if (shouldApplyFlixerDb) {
      const targetId =
        flixerDbPreview.value?.shortId ||
        flixerDbPreview.value?.slug ||
        flixerDbPreview.value?.id ||
        enteredFlixerId ||
        undefined
      const [flixerErr, flixerRes] = await catchError(
        applyPersonFlixerDb(props.personId, {
          flixerId: targetId,
          name: flixerDbQueryName.value.trim() || undefined,
        }),
      )
      if (flixerErr) {
        notify.error(describeRequestError(flixerErr, 'Could not apply metadata from FlixerDB.'))
        return
      }
      applyProfileState(flixerRes)
      flixerDbPreview.value = null
    }

    const nextProviderIds = {
      ...(props.profile?.providerIds ?? {}),
      ...(flixerDbQueryId.value.trim() ? { flixer: flixerDbQueryId.value.trim() } : {}),
    }
    const [error, res] = await catchError(
      updatePersonProfile(props.personId, {
        description: description.value.trim() || null,
        biography: biography.value.trim() || null,
        ...(hasLocalImage.value && !image.value.trim() ? {} : { image: image.value.trim() || null }),
        source: source.value.trim() || null,
        sourceUrl: sourceUrl.value.trim() || null,
        ...(Object.keys(nextProviderIds).length > 0 ? { providerIds: nextProviderIds } : {}),
      }),
    )
    if (error) {
      notify.error(describeRequestError(error, 'Could not update person profile.'))
      return
    }
    applyProfileState(res)
    notify.success(`Updated ${props.name}.`)
    confirm(true)
  } finally {
    saving.value = false
  }
}

async function onFileChosen(files: File[]) {
  const file = files[0]
  if (!file) return
  uploadingImage.value = true
  try {
    const [error, res] = await catchError(uploadPersonImage(props.personId, file))
    if (error) {
      notify.error(describeRequestError(error, 'Could not upload person photo.'))
      return
    }
    applyProfileState(res)
    notify.success(`Updated photo for ${props.name}.`)
  } finally {
    uploadingImage.value = false
  }
}

async function removePhoto() {
  deletingImage.value = true
  try {
    const [error, res] = await catchError(deletePersonImage(props.personId))
    if (error) {
      notify.error(describeRequestError(error, 'Could not remove person photo.'))
      return
    }
    applyProfileState(res)
    notify.success(`Removed custom photo for ${props.name}.`)
  } finally {
    deletingImage.value = false
  }
}

async function refreshFromProvider() {
  refreshing.value = true
  try {
    const [error, res] = await catchError(refreshPersonProfile(props.personId))
    if (error) {
      notify.error(describeRequestError(error, 'Could not refresh person from metadata provider.'))
      return
    }
    applyProfileState(res)
    notify.success(`Refreshed ${props.name} from metadata provider.`)
  } finally {
    refreshing.value = false
  }
}

function populateFormFromFlixerDb(match: PersonFlixerDbMatch) {
  if (match.description) description.value = match.description
  if (match.biography || match.overview) biography.value = match.biography || match.overview || ''
  const refId = match.shortId || match.slug || match.id
  if (refId) {
    flixerDbQueryId.value = refId
    source.value = 'FlixerDB'
    sourceUrl.value = `https://db.flixer.dev/title/${encodeURIComponent(refId)}`
  }
}

async function fetchFlixerDbById() {
  const id = flixerDbQueryId.value.trim()
  if (!id) {
    flixerDbError.value = 'Enter a FlixerDB ID or slug first.'
    return
  }
  flixerDbBusy.value = true
  flixerDbError.value = ''
  try {
    const [error, match] = await catchError(
      lookupPersonFlixerDb(props.personId, { flixerId: id }),
    )
    if (error) {
      flixerDbPreview.value = null
      flixerDbError.value = describeRequestError(error, 'Could not find matching FlixerDB entry.')
      return
    }
    flixerDbPreview.value = match
    populateFormFromFlixerDb(match)
  } finally {
    flixerDbBusy.value = false
  }
}

async function searchFlixerDb() {
  flixerDbBusy.value = true
  flixerDbError.value = ''
  try {
    const [error, match] = await catchError(
      lookupPersonFlixerDb(props.personId, {
        name: flixerDbQueryName.value.trim() || undefined,
      }),
    )
    if (error) {
      flixerDbPreview.value = null
      flixerDbError.value = describeRequestError(error, 'Could not find matching FlixerDB entry.')
      return
    }
    flixerDbPreview.value = match
    populateFormFromFlixerDb(match)
  } finally {
    flixerDbBusy.value = false
  }
}

async function applyFromFlixerDb() {
  flixerDbBusy.value = true
  try {
    const [error, res] = await catchError(
      applyPersonFlixerDb(props.personId, {
        flixerId: flixerDbPreview.value?.shortId || flixerDbPreview.value?.id || flixerDbQueryId.value.trim() || undefined,
        name: flixerDbQueryName.value.trim() || undefined,
      }),
    )
    if (error) {
      notify.error(describeRequestError(error, 'Could not apply metadata from FlixerDB.'))
      return
    }
    applyProfileState(res)
    notify.success(`Applied FlixerDB metadata to ${props.name}.`)
    confirm(true)
  } finally {
    flixerDbBusy.value = false
  }
}
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-4xl flex-col rounded-xl border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header border-b border-flixer-border/70 pb-4">
        <div class="flex items-center justify-between gap-3">
          <div class="flex min-w-0 items-center gap-2.5">
            <ModalTitle class="truncate text-lg font-semibold">Edit {{ name }}</ModalTitle>
            <StatusPill tone="accent">person</StatusPill>
          </div>
        </div>
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">
          Edit this person's details, artwork, and metadata providers.
        </ModalDescription>

        <nav class="mt-4 flex flex-wrap gap-1.5" role="tablist">
          <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.id"
            class="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition"
            :class="activeTab === tab.id
              ? 'border-flixer-accent/60 bg-flixer-primary/20 text-flixer-text'
              : 'border-flixer-border/60 bg-flixer-background/40 text-flixer-muted hover:border-flixer-border hover:text-flixer-text'"
            @click="activeTab = tab.id"
          >
            {{ tab.label }}
          </button>
        </nav>
      </header>

      <div class="mt-4 flex min-h-24 flex-1 flex-col gap-5 overflow-y-auto pr-1">
        <form v-show="activeTab === 'details'" id="person-edit-form" class="grid gap-4" @submit.prevent="save">
          <label class="flex flex-col gap-1 text-xs text-flixer-muted">
            Headline description
            <Input
              v-model="description"
              type="text"
              placeholder="e.g. American country singer-songwriter"
              :class="inputClass"
              :disabled="saving || refreshing"
            />
          </label>

          <label class="flex flex-col gap-1 text-xs text-flixer-muted">
            Biography
            <Textarea
              v-model="biography"
              rows="7"
              placeholder="Write a biography…"
              :class="inputClass"
              :disabled="saving || refreshing"
            />
          </label>

          <div class="grid gap-3 sm:grid-cols-2">
            <label class="flex flex-col gap-1 text-xs text-flixer-muted">
              Source label
              <Input
                v-model="source"
                type="text"
                placeholder="Manual / Wikipedia"
                :class="inputClass"
                :disabled="saving || refreshing"
              />
            </label>
            <label class="flex flex-col gap-1 text-xs text-flixer-muted">
              Source URL
              <Input
                v-model="sourceUrl"
                type="url"
                placeholder="https://…"
                :class="inputClass"
                :disabled="saving || refreshing"
              />
            </label>
          </div>
        </form>

        <section v-show="activeTab === 'providers'" aria-label="Provider IDs" class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="text-sm font-semibold text-flixer-text">Provider IDs</h3>
              <p class="text-xs text-flixer-muted">Changing the FlixerDB ID automatically pulls and applies FlixerDB metadata on save.</p>
            </div>
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="flex flex-col gap-1 text-xs text-flixer-muted">
              <span class="uppercase tracking-wider">FlixerDB</span>
              <Input
                v-model="flixerDbQueryId"
                type="text"
                maxlength="256"
                aria-label="Provider IDs flixer"
                placeholder="e.g. ars7rwd9"
                :class="inputClass"
                :disabled="saving || flixerDbBusy"
              />
            </label>
          </div>
        </section>

        <div v-show="activeTab === 'images'" class="space-y-4">
          <div class="flex flex-wrap items-center gap-4 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
            <PersonAvatar
              :key="imageVersion"
              :person-id="personId"
              :name="name"
              :has-image="currentHasImage"
              :width="240"
              class="aspect-square w-28 shrink-0 rounded-lg border border-flixer-border bg-flixer-surface"
            />
            <div class="min-w-0 flex-1 space-y-2.5">
              <p class="text-sm font-medium text-white">Profile Photo</p>
              <p class="text-xs text-flixer-muted">Upload a custom image file or set an external HTTPS image URL.</p>
              <div class="flex flex-wrap items-center gap-2">
                <UiFileTrigger
                  size="sm"
                  accept="image/*"
                  :disabled="uploadingImage || deletingImage"
                  :label="uploadingImage ? 'Uploading…' : 'Upload Photo'"
                  @change="onFileChosen"
                />
                <UiButton
                  v-if="hasLocalImage || image"
                  type="button"
                  variant="outline"
                  size="sm"
                  :disabled="deletingImage"
                  @click="removePhoto"
                >
                  {{ deletingImage ? 'Removing…' : 'Remove Custom Photo' }}
                </UiButton>
              </div>
            </div>
          </div>

          <label class="flex flex-col gap-1 text-xs text-flixer-muted">
            External Photo URL (https://...)
            <Input
              v-model="image"
              type="url"
              placeholder="https://…"
              :class="inputClass"
              :disabled="saving || uploadingImage"
            />
          </label>
        </div>

        <section v-show="activeTab === 'flixerdb'" aria-label="FlixerDB" class="space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 class="text-sm font-semibold text-flixer-text">Pull from FlixerDB</h3>
              <p class="text-xs text-flixer-muted">Fetch metadata, provider IDs, artwork, and credits from FlixerDB using your Flixer Cloud connection.</p>
            </div>
          </div>
          <div class="grid gap-3 rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-3.5 sm:grid-cols-[1fr_auto]">
            <label class="flex flex-col gap-1 text-xs text-flixer-muted">
              FlixerDB ID / Slug
              <Input
                v-model="flixerDbQueryId"
                type="text"
                maxlength="128"
                placeholder="e.g. ars7rwd9"
                :class="inputClass"
                :disabled="flixerDbBusy"
              />
            </label>
            <div class="flex items-end">
              <UiButton type="button" variant="secondary" size="sm" :disabled="flixerDbBusy" @click="fetchFlixerDbById">
                {{ flixerDbBusy ? 'Fetching…' : 'Fetch by ID' }}
              </UiButton>
            </div>
            <div class="grid gap-2 sm:col-span-2 sm:grid-cols-[1fr_auto]">
              <label class="flex flex-col gap-1 text-xs text-flixer-muted">
                Or search by Name
                <Input
                  v-model="flixerDbQueryName"
                  type="text"
                  maxlength="500"
                  placeholder="Artist or person name"
                  :class="inputClass"
                  :disabled="flixerDbBusy"
                />
              </label>
              <div class="flex items-end">
                <UiButton type="button" variant="outline" size="sm" :disabled="flixerDbBusy" @click="searchFlixerDb">
                  {{ flixerDbBusy ? 'Searching…' : 'Search FlixerDB' }}
                </UiButton>
              </div>
            </div>
          </div>
          <p v-if="flixerDbError" class="text-xs text-red-300">{{ flixerDbError }}</p>
          <div v-if="flixerDbPreview" class="space-y-3 rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-3.5 text-xs">
            <div class="flex items-start gap-3">
              <img
                v-if="flixerDbPreview.posterUrl"
                :src="flixerDbPreview.posterUrl"
                :alt="flixerDbPreview.title || name"
                class="size-16 shrink-0 rounded-lg border border-flixer-border object-cover bg-flixer-surface"
              >
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <p class="font-semibold text-white">
                    {{ flixerDbPreview.title || name }}
                    <span v-if="flixerDbPreview.shortId" class="ml-1 font-mono text-flixer-muted">({{ flixerDbPreview.shortId }})</span>
                  </p>
                  <UiButton type="button" variant="primary" size="xs" :disabled="flixerDbBusy || saving" @click="applyFromFlixerDb">
                    Apply now
                  </UiButton>
                </div>
                <p v-if="flixerDbPreview.description" class="italic text-flixer-muted">{{ flixerDbPreview.description }}</p>
                <p v-if="flixerDbPreview.biography || flixerDbPreview.overview" class="line-clamp-4 text-flixer-text/90">
                  {{ flixerDbPreview.biography || flixerDbPreview.overview }}
                </p>
              </div>
            </div>
            <div v-if="flixerDbPreview.credits?.length" class="space-y-1.5 border-t border-flixer-border/40 pt-2">
              <p class="font-medium text-flixer-muted">
                Albums, Movies &amp; Shows on FlixerDB ({{ flixerDbPreview.credits.length }})
              </p>
              <div class="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                <span
                  v-for="credit in flixerDbPreview.credits"
                  :key="credit.id"
                  class="inline-flex items-center gap-1 rounded border border-flixer-border/70 bg-flixer-surface/80 px-2 py-0.5 text-[11px] text-white"
                >
                  <span>{{ credit.title }}</span>
                  <span v-if="credit.year" class="text-flixer-muted">({{ credit.year }})</span>
                  <span class="text-[10px] uppercase text-flixer-accent">{{ credit.kind }}</span>
                </span>
              </div>
            </div>
          </div>
        </section>

        <div v-show="activeTab === 'provider'" class="space-y-4">
          <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p class="text-sm font-medium text-white">External Metadata Lookup</p>
                <p class="mt-0.5 text-xs text-flixer-muted">
                  Re-query flixer-indexer (Wikipedia / MusicBrainz) for biography, description, and photo.
                </p>
              </div>
              <UiButton type="button" variant="primary" size="sm" :disabled="refreshing" @click="refreshFromProvider">
                {{ refreshing ? 'Refreshing…' : 'Fetch Now' }}
              </UiButton>
            </div>
            <div class="grid gap-2 border-t border-flixer-border/50 pt-3 text-xs">
              <p><span class="text-flixer-muted">Current source:</span> <span class="text-white">{{ source || 'None' }}</span></p>
              <p v-if="sourceUrl" class="truncate"><span class="text-flixer-muted">Source URL:</span> <span class="text-flixer-accent">{{ sourceUrl }}</span></p>
              <p><span class="text-flixer-muted">Description:</span> <span class="text-white">{{ description || '—' }}</span></p>
            </div>
          </div>
        </div>
      </div>

      <div class="flixer-modal-actions mt-5 flex shrink-0 justify-end gap-2">
        <UiButton type="button" variant="primary" size="sm" :disabled="saving || refreshing || uploadingImage || flixerDbBusy" @click="save">
          {{ saving ? 'Saving…' : 'Save' }}
        </UiButton>
        <UiButton type="button" variant="secondary" size="sm" :disabled="saving" @click="close">Cancel</UiButton>
      </div>
    </ModalContent>
  </ModalRoot>
</template>
