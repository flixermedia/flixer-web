<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Input } from '@ui-sdk/vue/input'
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { browseMediaFolders, listMediaLibraries, listMediaRoots, type MediaLibrary, type MediaRoot } from '../../api'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiCheckbox from '../ui/UiCheckbox.vue'

export interface PickedFolder {
  rootId: string
  path: string
  label: string
}

defineOptions({ modalGroup: 'default' })

const props = defineProps<{ library?: MediaLibrary; initialRootId?: string }>()
const { close, confirm } = useModalContext<PickedFolder[]>()
const { t } = useI18n()

const roots = ref<MediaRoot[]>([])
const libraries = ref<MediaLibrary[]>([])
const rootId = ref('')
const path = ref('')
const pathInput = ref('/')
const directories = ref<string[]>([])
const selectedPaths = ref<string[]>([])
const loading = ref(false)
const error = ref('')
let requestId = 0

const segments = () => (path.value ? path.value.split('/') : [])
const currentRoot = () => roots.value.find((root) => root.id === rootId.value)

function normalizePath(value: string) {
  return value.trim().replace(/^\/+|\/+$/g, '')
}

function fullPath(relativePath: string) {
  const rootPath = currentRoot()?.path.replace(/\/+$/g, '') ?? ''
  return [rootPath, relativePath].filter(Boolean).join('/') || '/'
}

function contains(base: string, candidate: string) {
  const normalizedBase = base.replace(/\/+$/, '') || '/'
  const normalizedCandidate = candidate.replace(/\/+$/, '') || '/'
  return normalizedBase === '/' || normalizedCandidate === normalizedBase || normalizedCandidate.startsWith(`${normalizedBase}/`)
}

function membership(absolutePath: string) {
  const inside = new Set<string>()
  const containing = new Set<string>()
  for (const library of libraries.value) {
    for (const folder of library.folders) {
      if (!folder.location) continue
      if (contains(folder.location, absolutePath)) inside.add(library.name)
      else if (contains(absolutePath, folder.location)) containing.add(library.name)
    }
  }
  return { inside: [...inside].join(', '), containing: [...containing].join(', ') }
}

function allowed(relativePath: string) {
  if (!props.library) return true
  return props.library.folders.some((folder) => folder.rootId === rootId.value && contains(`/${folder.path}`, `/${relativePath}`))
}

async function load() {
  if (!rootId.value) return

  const thisRequest = ++requestId
  const requestedRootId = rootId.value
  const requestedPath = path.value
  loading.value = true

  try {
    const [requestError, result] = await catchError(browseMediaFolders(requestedRootId, requestedPath))
    if (thisRequest !== requestId) return

    if (requestError) {
      directories.value = []
      error.value = describeRequestError(requestError, t('admin.libraries.browseError'))
    } else {
      directories.value = result.directories
      error.value = ''
    }
  } finally {
    if (thisRequest === requestId) loading.value = false
  }
}

function navigate(nextPath: string) {
  path.value = normalizePath(nextPath)
  pathInput.value = path.value ? `/${path.value}` : '/'
  void load()
}

function openRoot(id: string) {
  rootId.value = id
  selectedPaths.value = []
  navigate(props.library?.folders.find((folder) => folder.rootId === id)?.path ?? '')
}

function backToRoots() {
  requestId++
  loading.value = false
  error.value = ''
  directories.value = []
  rootId.value = ''
  selectedPaths.value = []
}

function open(name: string) {
  navigate(path.value ? `${path.value}/${name}` : name)
}

function goUp() {
  navigate(segments().slice(0, -1).join('/'))
}

function browseToInput() {
  navigate(pathInput.value)
}

function toggleFolder(name: string) {
  const folderPath = path.value ? `${path.value}/${name}` : name
  if (!allowed(folderPath)) return
  selectedPaths.value = selectedPaths.value.includes(folderPath)
    ? selectedPaths.value.filter((selectedPath) => selectedPath !== folderPath)
    : [...selectedPaths.value, folderPath]
}

function choose() {
  const root = currentRoot()
  if (!root || loading.value || error.value) return

  const paths = selectedPaths.value.length ? selectedPaths.value : [path.value]
  if (!paths.every(allowed)) return
  confirm(paths.map((folderPath) => ({
    rootId: root.id,
    path: folderPath,
    label: [root.name, ...folderPath.split('/').filter(Boolean)].join(' / '),
  })))
}

onMounted(async () => {
  const [requestError, result] = await catchError(Promise.all([listMediaRoots(), listMediaLibraries()]))
  if (requestError) {
    error.value = describeRequestError(requestError, t('admin.libraries.browseError'))
    return
  }

  libraries.value = result[1]
  roots.value = props.library ? result[0].filter((root) => props.library?.folders.some((folder) => folder.rootId === root.id)) : result[0]
  if (props.initialRootId && roots.value.some((root) => root.id === props.initialRootId)) {
    openRoot(props.initialRootId)
  } else if (roots.value.length === 1) {
    openRoot(roots.value[0].id)
  }
})
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col rounded border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header flex shrink-0 items-start justify-between gap-4">
        <div>
          <ModalTitle class="text-xl font-semibold">{{ t(props.library ? 'admin.libraries.scanFoldersTitle' : 'admin.libraries.browseFolders') }}</ModalTitle>
          <ModalDescription class="mt-1 text-sm text-flixer-muted">{{ props.library ? t('admin.libraries.scanFoldersDescription', { library: props.library.name }) : t('admin.libraries.pickerDescription') }}</ModalDescription>
        </div>
        <Button type="button" class="grid size-8 shrink-0 place-items-center rounded border-0 bg-transparent p-0 text-flixer-muted transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" :aria-label="t('common.close')" @click="close()">
          <Icon icon="lucide:x" class="size-5" aria-hidden="true" />
        </Button>
      </header>

      <p v-if="error" role="alert" class="mt-3 shrink-0 text-sm text-red-300">{{ error }}</p>

      <div v-if="!rootId" class="mt-5 min-h-0 flex-1 overflow-y-auto">
        <p class="text-sm font-medium text-flixer-muted">{{ t('admin.libraries.chooseRoot') }}</p>
        <p v-if="roots.length === 0 && !error" class="mt-3 text-sm text-flixer-muted">{{ t(props.library ? 'admin.libraries.noLibraryRoots' : 'admin.libraries.noRoots') }}</p>
        <ul class="mt-3 grid gap-2">
          <li v-for="root in roots" :key="root.id">
            <Button type="button" class="block h-auto w-full rounded border border-flixer-border bg-flixer-background/70 px-4 py-3 text-left text-flixer-text transition hover:border-flixer-accent/50 hover:bg-white/5" @click="openRoot(root.id)">
              <span class="block font-medium">{{ root.name }}</span>
              <span class="mt-1 block truncate font-mono text-sm text-flixer-muted">{{ root.path }}</span>
              <span v-if="membership(root.path).inside" class="mt-1 block text-xs text-flixer-accent">{{ t('admin.libraries.inLibraries', { libraries: membership(root.path).inside }) }}</span>
              <span v-if="membership(root.path).containing" class="mt-1 block text-xs text-flixer-muted">{{ t('admin.libraries.containsLibraries', { libraries: membership(root.path).containing }) }}</span>
            </Button>
          </li>
        </ul>
      </div>

      <template v-else>
        <form class="mt-5 flex shrink-0 gap-2" @submit.prevent="browseToInput">
          <Input v-model="pathInput" :aria-label="t('admin.libraries.folderPath')" class="h-auto min-w-0 flex-1 rounded border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text outline-none transition focus:border-flixer-accent" @keydown.enter.prevent="browseToInput" />
          <Button type="submit" class="h-auto shrink-0 rounded border border-flixer-border bg-transparent px-4 py-2 text-sm font-medium text-flixer-text transition hover:bg-white/10 disabled:opacity-50" :disabled="loading">{{ t('admin.libraries.browse') }}</Button>
        </form>

        <section class="mt-3 flex min-h-64 flex-1 flex-col overflow-hidden rounded border border-flixer-border">
          <div class="flex shrink-0 items-center justify-between gap-3 border-b border-flixer-border px-4 py-3">
            <div class="min-w-0">
              <p class="text-sm font-medium">{{ t('admin.libraries.currentFolder') }}</p>
              <p class="mt-0.5 truncate font-mono text-sm text-flixer-muted">{{ fullPath(path) }}</p>
              <p v-if="membership(fullPath(path)).inside" class="mt-1 text-xs text-flixer-accent">{{ t('admin.libraries.inLibraries', { libraries: membership(fullPath(path)).inside }) }}</p>
              <p v-if="membership(fullPath(path)).containing" class="mt-1 text-xs text-flixer-muted">{{ t('admin.libraries.containsLibraries', { libraries: membership(fullPath(path)).containing }) }}</p>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <Button v-if="roots.length > 1" type="button" class="h-auto rounded border-0 bg-transparent px-2 py-1.5 text-sm text-flixer-muted transition hover:bg-white/10 hover:text-white" @click="backToRoots">{{ t('admin.libraries.roots') }}</Button>
              <Button type="button" class="inline-flex h-auto items-center gap-1 rounded border-0 bg-transparent px-2 py-1.5 text-sm text-flixer-muted transition hover:bg-white/10 hover:text-white disabled:opacity-40" :aria-label="t('admin.libraries.goUp')" :title="t('admin.libraries.goUp')" :disabled="!path || loading" @click="goUp">
                <Icon icon="lucide:arrow-up" class="size-4" aria-hidden="true" />
                <span>{{ t('admin.libraries.goUp') }}</span>
              </Button>
              <Button type="button" class="grid size-9 place-items-center rounded border-0 bg-transparent p-0 text-flixer-muted transition hover:bg-white/10 hover:text-white disabled:opacity-40" :aria-label="t('admin.libraries.refresh')" :title="t('admin.libraries.refresh')" :disabled="loading" @click="load">
                <Icon icon="lucide:refresh-cw" class="size-4" :class="loading ? 'animate-spin' : ''" aria-hidden="true" />
              </Button>
            </div>
          </div>

          <ul class="min-h-0 flex-1 overflow-y-auto p-2" :aria-label="t('admin.libraries.currentFolder')">
            <li v-if="loading && directories.length === 0" class="px-3 py-4 text-sm text-flixer-muted" role="status">{{ t('admin.libraries.browseLoading') }}</li>
            <li v-for="name in directories" :key="name" class="flex items-center gap-2 rounded px-2 py-1 transition hover:bg-white/5">
              <UiCheckbox :model-value="selectedPaths.includes(path ? `${path}/${name}` : name)" :disabled="!allowed(path ? `${path}/${name}` : name) || loading" :aria-label="t('admin.libraries.selectFolderName', { folder: name })" @click.stop @update:model-value="toggleFolder(name)" />
              <Icon icon="lucide:folder" class="size-5 shrink-0 text-flixer-muted" aria-hidden="true" />
              <Button type="button" class="block h-auto min-w-0 flex-1 truncate rounded-none border-0 bg-transparent px-0 py-1 text-left text-sm text-flixer-text transition hover:bg-transparent hover:text-flixer-accent disabled:opacity-50" :disabled="loading" @click="open(name)">{{ name }}</Button>
              <span v-if="membership(fullPath(path ? `${path}/${name}` : name)).inside" class="text-xs text-flixer-accent">{{ t('admin.libraries.inLibraries', { libraries: membership(fullPath(path ? `${path}/${name}` : name)).inside }) }}</span>
              <span v-if="membership(fullPath(path ? `${path}/${name}` : name)).containing" class="text-xs text-flixer-muted">{{ t('admin.libraries.containsLibraries', { libraries: membership(fullPath(path ? `${path}/${name}` : name)).containing }) }}</span>
            </li>
            <li v-if="!loading && directories.length === 0 && !error" class="px-3 py-4 text-sm text-flixer-muted">{{ t('admin.libraries.noSubfolders') }}</li>
          </ul>
        </section>

        <footer class="flixer-modal-actions mt-4 flex shrink-0 flex-wrap items-center justify-between gap-3">
          <p class="text-sm text-flixer-muted">{{ t('admin.libraries.selectFoldersHint') }}</p>
          <div class="flex justify-end gap-2">
            <Button type="button" class="h-auto rounded border border-flixer-border bg-transparent px-4 py-2 text-sm font-medium text-flixer-text transition hover:bg-white/10" @click="close()">{{ t('admin.libraries.cancel') }}</Button>
            <Button type="button" class="h-auto rounded border-0 bg-flixer-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-flixer-primary/80 disabled:opacity-50" :data-agent-confirm="props.library ? t('admin.libraries.scanFoldersTitle') : undefined" :disabled="loading || !!error || (!selectedPaths.length && !allowed(path))" @click="choose">{{ t(props.library ? (selectedPaths.length ? 'admin.libraries.scanSelectedFolders' : 'admin.libraries.scanCurrentFolder') : (selectedPaths.length ? 'admin.libraries.useSelectedFolders' : 'admin.libraries.useCurrentFolder')) }}</Button>
          </div>
        </footer>
      </template>
    </ModalContent>
  </ModalRoot>
</template>
