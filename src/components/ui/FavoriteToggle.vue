<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFavorites } from '../../composables/useFavorites'

const props = withDefaults(defineProps<{ itemId: string; compact?: boolean; kind?: 'item' | 'person' }>(), { kind: 'item' })
const { t } = useI18n()
const favorites = useFavorites()
const active = computed(() => (props.kind === 'person' ? favorites.isFavoritePerson(props.itemId) : favorites.isFavorite(props.itemId)))
onMounted(() => void (props.kind === 'person' ? favorites.loadPeople() : favorites.load()).catch(() => undefined))
function toggle() {
  void (props.kind === 'person' ? favorites.togglePerson(props.itemId) : favorites.toggle(props.itemId)).catch(() => undefined)
}
</script>

<template>
  <Button type="button" class="shrink-0 p-0 transition motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent" :class="[compact ? 'grid size-10 place-items-center rounded border-0 bg-white/10 text-white hover:bg-white/20' : 'inline-flex h-12 w-12 items-center justify-center rounded border border-white/30 bg-white/10 text-white hover:bg-white/20', active ? 'text-rose-400' : compact ? '' : 'text-white/70']" :aria-label="t(active ? 'social.removeFavorite' : 'social.addFavorite')" :aria-pressed="active" :title="t(active ? 'social.removeFavorite' : 'social.addFavorite')" @click="toggle">
    <Icon icon="lucide:heart" class="size-5" :class="active ? 'fill-current [&>path]:fill-current' : 'fill-none'" aria-hidden="true" />
  </Button>
</template>
