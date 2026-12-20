<script setup lang="ts">
import { Field, FieldLabel } from '@ui-sdk/vue/field'
import { Input } from '@ui-sdk/vue/input'
import UiButton from '../ui/UiButton.vue'
import UiSelect from '../ui/UiSelect.vue'
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { saveRequestService, testRequestService, type MediaLibrary, type RequestServiceInput, type RequestServiceTest, type RequestServiceView } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import TextInput from '../ui/TextInput.vue'
import AdminToggle from './AdminToggle.vue'

defineOptions({ modalGroup: 'default' })

const props = defineProps<{ service?: RequestServiceView; libraries: MediaLibrary[] }>()
const { close, confirm } = useModalContext<boolean>()
const { t } = useI18n()

const kindTypes = { radarr: ['movies', 'mixed'], sonarr: ['tvshows', 'mixed'], lidarr: ['music', 'mixed'], fetcher: ['movies', 'tvshows', 'music', 'books', 'mixed'] } as const
const serviceKindOptions = [
  { value: 'fetcher', label: 'Flixer Fetcher' },
  { value: 'sonarr', label: 'Sonarr' },
  { value: 'radarr', label: 'Radarr' },
  { value: 'lidarr', label: 'Lidarr' },
] satisfies Array<{ value: RequestServiceInput['kind']; label: string }>
function compatibleFor(kind: RequestServiceInput['kind']) {
  return props.libraries.filter((library) => (kindTypes[kind] as readonly string[]).includes(library.type))
}

const selectClass = 'mt-1.5 w-full rounded border border-flixer-border bg-flixer-background px-4 py-3 text-sm text-flixer-text focus-visible:outline-2 focus-visible:outline-flixer-accent'
const labelClass = 'block text-xs font-medium text-flixer-muted'

const editingId = props.service?.id
const draft = reactive<RequestServiceInput>(
  props.service
    ? (() => {
        const { id: _id, hasKey: _hasKey, ...input } = props.service
        return { ...input, libraryId: props.service.libraryId ?? '', allowedLibraryIds: props.service.allowedLibraryIds ?? [], apiKey: '' }
      })()
    : { kind: 'sonarr', libraryId: compatibleFor('sonarr').length === 1 ? compatibleFor('sonarr')[0].id : '', allowedLibraryIds: [], name: '', url: '', enabled: true, isDefault: false, rootFolder: '', qualityProfileId: 0, metadataProfileId: null, languageProfileId: null, minimumAvailability: null, seasonFolders: true, tags: [], apiKey: '' },
)
const testResult = ref<RequestServiceTest | null>(null)
const testing = ref(false)
const saving = ref(false)
const isFetcher = computed(() => draft.kind === 'fetcher')
const compatibleLibraries = computed(() => compatibleFor(draft.kind))
const canSave = computed(() =>
  isFetcher.value
    ? Boolean(draft.name && draft.url)
    : Boolean(draft.name && draft.url && draft.libraryId && compatibleLibraries.value.some((library) => library.id === draft.libraryId)),
)

function changeKind(kind: RequestServiceInput['kind'] | null) {
  if (!kind) return
  draft.kind = kind
  const compatible = compatibleFor(kind)
  draft.libraryId = compatible.length === 1 ? compatible[0].id : ''
  testResult.value = null
}

function toggleAllowedLibrary(libraryId: string) {
  const current = new Set(draft.allowedLibraryIds ?? [])
  if (current.has(libraryId)) current.delete(libraryId)
  else current.add(libraryId)
  draft.allowedLibraryIds = Array.from(current)
}

async function test() {
  testing.value = true
  try {
    const [error, result] = await catchError(testRequestService({ kind: draft.kind, url: draft.url, apiKey: draft.apiKey ?? '', serviceId: editingId }))
    if (error) {
      notify.error(describeRequestError(error, t('admin.requests.testFailed')))
    } else {
      testResult.value = result
      if (result.qualityProfiles.length && !result.qualityProfiles.some(({ id }) => id === draft.qualityProfileId)) draft.qualityProfileId = result.qualityProfiles[0].id
      if (result.rootFolders.length && !result.rootFolders.some(({ path }) => path === draft.rootFolder)) draft.rootFolder = result.rootFolders[0].path
      if (!result.ok) notify.error(result.error || t('admin.requests.testFailed'))
      else notify.success(t('admin.requests.connectionOk', { version: result.version || 'Connected' }))
    }
  } finally {
    testing.value = false
  }
}

async function save() {
  if (!canSave.value) return
  saving.value = true
  try {
    const payload: RequestServiceInput = {
      ...draft,
      apiKey: draft.apiKey || undefined,
      allowedLibraryIds: isFetcher.value ? (draft.allowedLibraryIds?.length ? draft.allowedLibraryIds : null) : null,
    }
    const [error] = await catchError(saveRequestService(payload, editingId))
    if (error) {
      notify.error(describeRequestError(error, t('admin.requests.saveError')))
    } else {
      confirm(true)
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col rounded border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header">
        <ModalTitle class="shrink-0 text-lg font-semibold">{{ editingId ? t('admin.requests.editService') : t('admin.requests.addService') }}</ModalTitle>
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">{{ isFetcher ? 'Configure Flixer Fetcher connection and allowed destination libraries.' : t('admin.requests.servicesDescription') }}</ModalDescription>
      </header>

      <form class="flixer-modal-form mt-5" @submit.prevent="save">
        <div class="flixer-modal-form-body gap-4">
          <div class="grid gap-4 sm:grid-cols-2">
          <Field :class="labelClass">
            <FieldLabel>{{ t('admin.requests.serviceKind') }}</FieldLabel>
            <UiSelect
              :model-value="draft.kind"
              :aria-label="t('admin.requests.serviceKind')"
              class="mt-1.5"
              :options="serviceKindOptions"
              @update:model-value="changeKind($event as RequestServiceInput['kind'])"
            />
          </Field>
          <TextInput v-model="draft.name" :label="t('admin.requests.name')" name="serviceName" required maxlength="100" autocomplete="off" />
          <TextInput v-model="draft.url" :label="t('admin.requests.url')" type="url" name="serviceUrl" required autocomplete="off" />
          <TextInput v-model="draft.apiKey" :label="t('admin.requests.apiKey')" type="password" name="serviceApiKey" :placeholder="isFetcher ? t('admin.requests.optionalSharedSecret') : editingId ? '••••••••' : ''" autocomplete="new-password" />
        </div>

          <template v-if="!isFetcher">
          <label :class="labelClass"
            >{{ t('admin.requests.library') }}
            <UiSelect
              :model-value="draft.libraryId ?? undefined"
              @update:model-value="(value) => (draft.libraryId = value ?? '')"
              class="mt-1 w-full"
              :disabled="compatibleLibraries.length === 0"
              :placeholder="t('admin.requests.selectLibrary')"
              :options="compatibleLibraries.map((library) => ({ value: library.id, label: library.type === 'mixed' ? `${library.name} · ${t('admin.requests.mixedLibrary')}` : library.name }))"
            />
            <span class="mt-1.5 block text-[11px]">{{ t('admin.requests.libraryHint') }}</span>
            <span v-if="compatibleLibraries.length === 0" class="mt-2 block rounded border border-amber-300/20 bg-amber-300/[0.06] p-2.5 text-xs leading-5 text-amber-200"
              >{{ t('admin.requests.noCompatibleLibrary') }}
              <RouterLink :to="{ name: 'admin', query: { tab: 'library' } }" class="font-semibold underline underline-offset-2" @click="close()">{{ t('admin.requests.goToLibraries') }}</RouterLink></span
            >
          </label>

          <div class="grid gap-4 sm:grid-cols-2">
            <label :class="labelClass"
              >{{ t('admin.requests.qualityProfile') }}
              <UiSelect
                :model-value="String(draft.qualityProfileId ?? '')"
                class="mt-1 w-full"
                :options="[
                  ...(!testResult && draft.qualityProfileId ? [{ value: String(draft.qualityProfileId), label: `#${draft.qualityProfileId}` }] : []),
                  ...(testResult?.qualityProfiles ?? []).map((entry) => ({ value: String(entry.id), label: entry.name })),
                ]"
                @update:model-value="(v) => { draft.qualityProfileId = Number(v) }"
              />
            </label>
            <label :class="labelClass"
              >{{ t('admin.requests.rootFolder') }}
              <UiSelect
                v-if="testResult?.rootFolders.length"
                v-model="draft.rootFolder"
                class="mt-1 w-full"
                :options="testResult.rootFolders.map((entry) => ({ value: entry.path, label: entry.path }))"
              />
              <Input v-else :model-value="draft.rootFolder ?? ''" :class="selectClass" class="h-auto" @update:model-value="draft.rootFolder = String($event)" />
            </label>
            <label v-if="draft.kind === 'lidarr'" :class="labelClass"
              >{{ t('admin.requests.metadataProfile') }}
              <UiSelect
                :model-value="String(draft.metadataProfileId ?? '')"
                class="mt-1 w-full"
                :options="(testResult?.metadataProfiles ?? []).map((entry) => ({ value: String(entry.id), label: entry.name }))"
                @update:model-value="(v) => { draft.metadataProfileId = Number(v) }"
              />
            </label>
            <label v-if="draft.kind === 'sonarr' && testResult?.languageProfiles.length" :class="labelClass"
              >{{ t('admin.requests.languageProfile') }}
              <UiSelect
                :model-value="String(draft.languageProfileId ?? '')"
                class="mt-1 w-full"
                :options="(testResult?.languageProfiles ?? []).map((entry) => ({ value: String(entry.id), label: entry.name }))"
                @update:model-value="(v) => { draft.languageProfileId = Number(v) }"
              />
            </label>
            <label v-if="draft.kind === 'radarr'" :class="labelClass"
              >{{ t('admin.requests.minimumAvailability') }}
              <UiSelect
                :model-value="draft.minimumAvailability ?? ''"
                class="mt-1 w-full"
                :options="[
                  { value: 'announced', label: 'announced' },
                  { value: 'inCinemas', label: 'inCinemas' },
                  { value: 'released', label: 'released' },
                ]"
                @update:model-value="draft.minimumAvailability = $event || null"
              />
            </label>
          </div>
          </template>
          <template v-else>
            <div class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-3.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p class="text-xs font-semibold text-flixer-text">Allowed Libraries</p>
                  <p class="mt-0.5 text-[11px] text-flixer-muted">Leave all unchecked to allow any writable library, or select specific libraries Flixer Fetcher may import into.</p>
                </div>
                <UiButton
                  v-if="draft.allowedLibraryIds?.length"
                  type="button"
                  size="sm"
                  variant="outline"
                  @click="draft.allowedLibraryIds = []"
                >
                  Allow all
                </UiButton>
              </div>
              <div v-if="compatibleLibraries.length" class="mt-3 grid gap-2 sm:grid-cols-2">
                <label
                  v-for="library in compatibleLibraries"
                  :key="library.id"
                  class="flex cursor-pointer items-center justify-between gap-2 rounded border px-3 py-2 text-xs transition"
                  :class="draft.allowedLibraryIds?.includes(library.id) ? 'border-flixer-accent/60 bg-flixer-primary/15 text-flixer-text' : 'border-flixer-border/60 bg-flixer-surface/40 text-flixer-muted hover:border-flixer-border'"
                >
                  <span class="flex min-w-0 items-center gap-2">
                    <input
                      type="checkbox"
                      class="size-3.5 rounded border-flixer-border accent-flixer-primary"
                      :checked="Boolean(draft.allowedLibraryIds?.includes(library.id))"
                      @change="toggleAllowedLibrary(library.id)"
                    />
                    <span class="truncate font-medium text-flixer-text">{{ library.name }}</span>
                  </span>
                  <span class="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-flixer-muted">{{ library.type }}</span>
                </label>
              </div>
              <p v-else class="mt-2 text-xs text-amber-200">
                {{ t('admin.requests.noCompatibleLibrary') }}
                <RouterLink :to="{ name: 'admin', query: { tab: 'library' } }" class="font-semibold underline underline-offset-2" @click="close()">{{ t('admin.requests.goToLibraries') }}</RouterLink>
              </p>
            </div>
            <label v-if="testResult?.qualityProfiles.length" :class="labelClass">
              {{ t('admin.requests.qualityProfile') }}
              <UiSelect
                :model-value="String(draft.qualityProfileId ?? '')"
                class="mt-1 w-full"
                :options="testResult.qualityProfiles.map((entry) => ({ value: String(entry.id), label: entry.name }))"
                @update:model-value="(v) => { draft.qualityProfileId = Number(v) }"
              />
            </label>
          </template>

          <div>
            <AdminToggle v-if="draft.kind === 'sonarr'" v-model="draft.seasonFolders" :label="t('admin.requests.seasonFolders')" />
            <AdminToggle v-model="draft.isDefault" :label="t('admin.requests.defaultService')" />
            <AdminToggle v-model="draft.enabled" :label="t('admin.requests.serviceEnabled')" />
          </div>

          <p v-if="testResult?.ok" class="rounded border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-xs text-emerald-200">{{ t('admin.requests.connectionOk', { version: testResult.version || 'Connected' }) }}</p>

        </div>
        <div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <UiButton type="button" variant="outline" :disabled="saving" @click="close()">{{ t('common.cancel') }}</UiButton>
          <UiButton type="button" variant="outline" :disabled="testing || !draft.url" @click="test">{{ testing ? t('common.loading') : t('admin.requests.testConnection') }}</UiButton>
          <UiButton type="submit" variant="primary" :disabled="saving || !canSave">{{ t('common.save') }}</UiButton>
        </div>
      </form>
    </ModalContent>
  </ModalRoot>
</template>
