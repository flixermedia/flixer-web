<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@iconify/vue'
import { listMediaLibraries, saveAppearanceSettings, type AppearanceState, type MediaLibrary } from '../../api'
import { notify } from '../../composables/notify'
import { contrastRatio } from '../../composables/themeCss'
import { refreshAppearance } from '../../composables/useAppearance'
import { describeRequestError } from '../../composables/useProfile'
import AdminSection from './AdminSection.vue'
import UiButton from '../ui/UiButton.vue'
import UiColorPicker from '../ui/UiColorPicker.vue'

const props = defineProps<{ state: AppearanceState }>()
const emit = defineEmits<{ saved: [state: AppearanceState] }>()
const { t } = useI18n()

const libraries = ref<MediaLibrary[]>([])
const colors = ref<Record<string, string>>({})
const saving = ref(false)
const dirty = computed(() => JSON.stringify(sorted(colors.value)) !== JSON.stringify(sorted(props.state.libraryAccents)))

function sorted(value: Record<string, string>) {
  return Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
}

watch(() => props.state.libraryAccents, (accents) => (colors.value = { ...accents }), { immediate: true })
onMounted(async () => {
  libraries.value = await listMediaLibraries().catch(() => [])
})

function set(id: string, value: string) {
  colors.value = { ...colors.value, [id]: value }
}

function clear(id: string) {
  const { [id]: _removed, ...rest } = colors.value
  colors.value = rest
}

async function save() {
  if (saving.value) return
  saving.value = true
  try {
    const next = await saveAppearanceSettings({ libraryAccents: colors.value })
    notify.success(t('admin.appearance.libraryAccents.saved'))
    emit('saved', next)
    await refreshAppearance()
  } catch (error) {
    notify.error(describeRequestError(error, t('admin.appearance.libraryAccents.saveError')))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AdminSection v-if="libraries.length" :title="t('admin.appearance.libraryAccents.title')" :description="t('admin.appearance.libraryAccents.description')">
    <template #actions>
      <UiButton variant="primary" size="sm" :disabled="!dirty || saving" @click="save">{{ saving ? t('admin.appearance.saving') : t('admin.appearance.libraryAccents.save') }}</UiButton>
    </template>
    <ul class="grid gap-2 sm:grid-cols-2">
      <li v-for="library in libraries" :key="library.id" class="flex items-center gap-3 rounded border border-flixer-border bg-flixer-background/30 p-2">
        <div class="w-32 shrink-0">
          <UiColorPicker
            :model-value="colors[library.id] ?? '#7645d7'"
            :aria-label="library.name"
            @update:model-value="set(library.id, $event)"
          />
        </div>
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">{{ library.name }}</p>
          <p v-if="colors[library.id] && contrastRatio(colors[library.id], '#ffffff') < 3" class="flex items-center gap-1 text-[11px] text-amber-400"><Icon icon="lucide:triangle-alert" class="size-3" />{{ t('admin.appearance.libraryAccents.lowContrast') }}</p>
          <p v-else class="text-[11px] text-flixer-muted">{{ colors[library.id] ?? t('admin.appearance.libraryAccents.themeDefault') }}</p>
        </div>
        <UiButton v-if="colors[library.id]" variant="ghost" size="icon-sm" icon="lucide:rotate-ccw" :aria-label="t('admin.appearance.libraryAccents.clear')" @click="clear(library.id)" />
      </li>
    </ul>
  </AdminSection>
</template>
