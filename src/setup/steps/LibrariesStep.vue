<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { openModal } from '@kolirt/vue-modal'
import { computed, inject, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  createMediaLibrary,
  deleteMediaLibrary,
  listMediaLibraries,
  listMediaRoots,
  listNetworkShares,
  type MediaLibrary,
  type MediaLibraryType,
  type MediaRoot,
  type NetworkShare,
} from '../../api'
import MediaFolderPicker, { type PickedFolder } from '../../components/admin/MediaFolderPicker.vue'
import TextInput from '../../components/ui/TextInput.vue'
import UiSelect from '../../components/ui/UiSelect.vue'
import SetupNotice from '../SetupNotice.vue'
import StepFrame from '../StepFrame.vue'
import { WIZARD_KEY } from '../stepContract'
import { catchError } from '../../utils/catchError'

const { t } = useI18n()
const wizard = inject(WIZARD_KEY)!

const libraries = ref<MediaLibrary[]>([])
const roots = ref<MediaRoot[]>([])
const shares = ref<NetworkShare[]>([])
const busy = ref(false)
const adding = ref(false)
const message = ref('')

// New library form
const name = ref('')
const type = ref<MediaLibraryType>('movies')
const selectedRootId = ref('')
const folderPath = ref('')
const pickedFolders = ref<PickedFolder[]>([])

const libraryTypes: { value: MediaLibraryType; icon: string; labelKey: string }[] = [
  { value: 'movies', icon: 'lucide:film', labelKey: 'setup.libraries.types.movies' },
  { value: 'tvshows', icon: 'lucide:tv', labelKey: 'setup.libraries.types.tv' },
  { value: 'music', icon: 'lucide:music', labelKey: 'setup.libraries.types.music' },
  { value: 'homevideos', icon: 'lucide:video', labelKey: 'setup.libraries.types.homeVideos' },
]

const rootOptions = computed(() => {
  const shareByRoot = new Map(shares.value.map((share) => [share.rootId, share]))
  return roots.value.map((root) => {
    const share = shareByRoot.get(root.id)
    if (share) {
      return {
        value: root.id,
        label: `${root.name} (${share.protocol.toUpperCase()} · ${t(`admin.networkShares.status.${share.status}`)})`,
      }
    }
    return {
      value: root.id,
      label: `${root.name} (${root.path})`,
    }
  })
})

onMounted(async () => {
  const [existing, mediaRoots, networkShares] = await Promise.all([
    listMediaLibraries().catch(() => [] as MediaLibrary[]),
    listMediaRoots().catch(() => [] as MediaRoot[]),
    listNetworkShares().catch(() => [] as NetworkShare[]),
  ])

  libraries.value = existing
  roots.value = mediaRoots
  shares.value = networkShares
  if (!selectedRootId.value && mediaRoots.length > 0) {
    selectedRootId.value = mediaRoots[0].id
  }
})

async function browseFolders(): Promise<void> {
  const result = await openModal<PickedFolder[]>(MediaFolderPicker, {
    props: { initialRootId: selectedRootId.value || undefined },
  }).catch(() => null)
  if (Array.isArray(result) && result.length > 0) {
    for (const folder of result) {
      if (!pickedFolders.value.some((existing) => existing.rootId === folder.rootId && existing.path === folder.path)) {
        pickedFolders.value.push(folder)
      }
    }
    selectedRootId.value = result[0].rootId
    folderPath.value = ''
  }
}

function removePickedFolder(index: number): void {
  pickedFolders.value = pickedFolders.value.filter((_, i) => i !== index)
}

async function addLibrary(): Promise<void> {
  const trimmedName = name.value.trim()
  if (!trimmedName) {
    message.value = t('setup.libraries.nameRequired')
    return
  }
  const activeRootId = selectedRootId.value || roots.value[0]?.id || ''
  const typedFolders = folderPath.value
    .split(',')
    .map((p) => p.trim().replace(/^\/+/, ''))
    .filter(Boolean)
    .map((path) => ({ rootId: activeRootId, path }))

  const folders = [
    ...pickedFolders.value.map((f) => ({ rootId: f.rootId, path: f.path })),
    ...typedFolders,
  ]

  if (folders.length === 0) {
    message.value = t('setup.libraries.folderRequired')
    return
  }

  adding.value = true
  message.value = ''
  try {
    const [err, created] = await catchError(createMediaLibrary({ name: trimmedName, type: type.value, folders }))
    if (err || !created) {
      message.value = err instanceof Error ? err.message : t('setup.errors.generic')
      return
    }
    libraries.value = [...libraries.value, created]
    name.value = ''
    folderPath.value = ''
    pickedFolders.value = []
  } finally {
    adding.value = false
  }
}

async function removeLibrary(id: string): Promise<void> {
  const [err] = await catchError(deleteMediaLibrary(id))
  if (!err) {
    libraries.value = libraries.value.filter((lib) => lib.id !== id)
  }
}

async function submit(): Promise<boolean> {
  wizard.progress.value.completedSteps = [...new Set([...wizard.progress.value.completedSteps, 'libraries'])]
  return true
}

defineExpose({ submit })
</script>

<template>
  <StepFrame :title="t('setup.libraries.title')" :description="t('setup.libraries.description')" optional>
    <!-- Existing Libraries -->
    <div v-if="libraries.length > 0" class="flex flex-col gap-2">
      <div
        v-for="lib in libraries"
        :key="lib.id"
        class="flex items-center justify-between gap-3 rounded-xl border border-flixer-border/80 bg-flixer-surface/60 px-4 py-3"
      >
        <div class="flex items-center gap-3 min-w-0">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-flixer-primary/15 text-flixer-accent">
            <Icon icon="lucide:folder-check" class="size-4" aria-hidden="true" />
          </span>
          <div class="min-w-0">
            <p class="truncate text-sm font-semibold text-flixer-text">{{ lib.name }}</p>
            <p class="truncate text-xs text-flixer-muted">{{ lib.type }} · {{ lib.folders.map((f) => f.location).join(', ') }}</p>
          </div>
        </div>
        <Button type="button" class="h-8 rounded-lg border border-flixer-border bg-transparent px-2.5 text-xs text-flixer-muted hover:text-rose-400" :aria-label="t('common.delete')" @click="void removeLibrary(lib.id)">
          <Icon icon="lucide:trash-2" class="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>

    <!-- Add Library Card -->
    <div class="flex flex-col gap-4 rounded-xl border border-flixer-border/80 bg-flixer-surface/50 p-4">
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          v-for="item in libraryTypes"
          :key="item.value"
          type="button"
          class="flex flex-col items-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-semibold transition"
          :class="
            type === item.value
              ? 'border-flixer-accent/60 bg-flixer-primary/15 text-flixer-text'
              : 'border-flixer-border/70 bg-flixer-background/40 text-flixer-muted hover:border-flixer-border hover:text-flixer-text'
          "
          @click="type = item.value"
        >
          <Icon :icon="item.icon" class="size-4" aria-hidden="true" />
          {{ t(item.labelKey) }}
        </button>
      </div>

      <div class="flex flex-col gap-3">
        <TextInput v-model="name" :label="t('setup.libraries.name')" placeholder="Movies" :disabled="adding || busy" />
        <div v-if="rootOptions.length > 0" class="flex min-w-0 flex-col gap-1.5">
          <label class="text-xs font-semibold text-flixer-muted">{{ t('setup.libraries.storageRoot') }}</label>
          <UiSelect v-model="selectedRootId" :options="rootOptions" :aria-label="t('setup.libraries.storageRoot')" />
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div class="flex-1">
            <TextInput
              v-model="folderPath"
              :label="t('setup.libraries.folder')"
              placeholder="movies"
              :disabled="adding || busy"
            />
          </div>
          <Button type="button" class="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-flixer-border bg-transparent px-3.5 text-xs font-semibold text-flixer-accent transition hover:border-flixer-accent/50 hover:bg-white/5" :disabled="adding || busy" @click="void browseFolders()">
            <Icon icon="lucide:folder-search" class="size-4 shrink-0" aria-hidden="true" />
            <span>{{ t('setup.libraries.browse') }}</span>
          </Button>
        </div>

        <div v-if="pickedFolders.length > 0" class="flex flex-wrap gap-1.5 pt-1">
          <span
            v-for="(folder, idx) in pickedFolders"
            :key="`${folder.rootId}:${folder.path}`"
            class="inline-flex items-center gap-1.5 rounded-md border border-flixer-border bg-flixer-background/70 px-2.5 py-1 text-xs text-flixer-text"
          >
            <Icon icon="lucide:folder" class="size-3.5 text-flixer-accent" aria-hidden="true" />
            <span>{{ folder.label }}</span>
            <button
              type="button"
              class="text-flixer-muted hover:text-rose-400"
              :aria-label="t('common.delete')"
              @click="removePickedFolder(idx)"
            >
              <Icon icon="lucide:x" class="size-3" aria-hidden="true" />
            </button>
          </span>
        </div>
      </div>

      <div>
        <Button type="button" class="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-flixer-accent/40 bg-flixer-primary/15 px-4 text-xs font-semibold text-flixer-text transition hover:bg-flixer-primary/25 disabled:opacity-50" :disabled="adding || busy || !name.trim()" @click="void addLibrary()">
          <Icon icon="lucide:plus" class="size-3.5 shrink-0" aria-hidden="true" />
          <span>{{ adding ? t('setup.working') : t('setup.libraries.add') }}</span>
        </Button>
      </div>
    </div>

    <SetupNotice v-if="message" kind="error">{{ message }}</SetupNotice>
  </StepFrame>
</template>
