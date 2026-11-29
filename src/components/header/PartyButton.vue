<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useParty } from '../../composables/useParty'
import PartyPanel from '../party/PartyPanel.vue'

defineProps<{ buttonClass: string }>()

const { t } = useI18n()
const party = useParty()
const open = ref(false)
const root = ref<HTMLElement | null>(null)

const current = computed(() => party.party.value)
const reconnecting = computed(() => party.status.value === 'reconnecting')
const label = computed(() => (reconnecting.value ? t('party.reconnecting') : t(current.value?.kind === 'music' ? 'party.listeningTogether' : 'party.watchingTogether')))

function onDocumentClick(event: MouseEvent) {
  if (open.value && root.value && !root.value.contains(event.target as Node)) open.value = false
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div v-if="current" ref="root" class="relative">
    <Button type="button" :class="buttonClass" class="border-0 bg-transparent p-0" :aria-label="label" :title="label" aria-haspopup="dialog" :aria-expanded="open" @click="open = !open">
      <Icon icon="lucide:users-round" class="size-5" aria-hidden="true" />
      <span class="absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold leading-4 text-flixer-background" :class="reconnecting ? 'bg-amber-400' : 'bg-flixer-accent'">{{ current.members.length }}</span>
    </Button>
    <Transition name="party-panel">
      <div v-if="open" class="theme-dark absolute right-0 top-full z-50 mt-3 w-64 max-w-[calc(100vw-2rem)] origin-top-right rounded-xl border border-white/12 bg-flixer-surface/95 p-2 text-flixer-text shadow-2xl shadow-black/70 backdrop-blur-2xl">
        <PartyPanel @left="open = false" />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.party-panel-enter-active,
.party-panel-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}
.party-panel-enter-from,
.party-panel-leave-to {
  opacity: 0;
  transform: translateY(-0.25rem) scale(0.98);
}
@media (prefers-reduced-motion: reduce) {
  .party-panel-enter-active,
  .party-panel-leave-active {
    transition: none;
  }
}
</style>
