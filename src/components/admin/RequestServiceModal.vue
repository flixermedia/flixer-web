<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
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

const kindTypes = { radarr: ['movies', 'mixed'], sonarr: ['tvshows', 'mixed'], lidarr: ['music', 'mixed'] } as const
const serviceKindOptions = [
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
        return { ...input, libraryId: props.service.libraryId ?? '', apiKey: '' }
      })()
    : { kind: 'sonarr', libraryId: compatibleFor('sonarr').length === 1 ? compatibleFor('sonarr')[0].id : '', name: '', url: '', enabled: true, isDefault: false, rootFolder: '', qualityProfileId: 0, metadataProfileId: null, languageProfileId: null, minimumAvailability: null, seasonFolders: true, tags: [], apiKey: '' },
)
const testResult = ref<RequestServiceTest | null>(null)
const testing = ref(false)
const saving = ref(false)
const compatibleLibraries = computed(() => compatibleFor(draft.kind))
const canSave = computed(() => Boolean(draft.name && draft.url && draft.libraryId && compatibleLibraries.value.some((library) => library.id === draft.libraryId)))

function changeKind(kind: RequestServiceInput['kind'] | null) {
  if (!kind) return
  draft.kind = kind
  const compatible = compatibleFor(kind)
  draft.libraryId = compatible.length === 1 ? compatible[0].id : ''
  testResult.value = null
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
    }
  } finally {
    testing.value = false
  }
}

async function save() {
  if (!canSave.value) return
  saving.value = true
  try {
    const [error] = await catchError(saveRequestService({ ...draft, apiKey: draft.apiKey || undefined }, editingId))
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
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">{{ t('admin.requests.servicesDescription') }}</ModalDescription>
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
          <TextInput v-model="draft.apiKey" :label="t('admin.requests.apiKey')" type="password" name="serviceApiKey" :placeholder="editingId ? '••••••••' : ''" autocomplete="new-password" />
        </div>

          <label :class="labelClass"
            >{{ t('admin.requests.library') }}
            <UiSelect
              v-model="draft.libraryId"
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

          <div>
            <AdminToggle v-if="draft.kind === 'sonarr'" v-model="draft.seasonFolders" :label="t('admin.requests.seasonFolders')" />
            <AdminToggle v-model="draft.isDefault" :label="t('admin.requests.defaultService')" />
            <AdminToggle v-model="draft.enabled" :label="t('admin.requests.serviceEnabled')" />
          </div>

          <p v-if="testResult?.ok && testResult.version" class="rounded border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-xs text-emerald-200">{{ t('admin.requests.connectionOk', { version: testResult.version }) }}</p>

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
