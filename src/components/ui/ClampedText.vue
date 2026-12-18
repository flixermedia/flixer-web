<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { Button } from '@ui-sdk/vue/button'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import TextModal from './TextModal.vue'

const props = defineProps<{ text: string; title: string; clip?: boolean }>()
const { t } = useI18n()
const element = ref<HTMLElement | null>(null)
const overflowing = ref(false)
function stripHtml(raw: string): string {
  if (!/<[a-z][\s\S]*>/i.test(raw)) return raw
  const withBreaks = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h[1-6]|li|blockquote)>/gi, '\n\n')
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(withBreaks, 'text/html')
    const text = doc.body.textContent ?? ''
    return text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  }
  return withBreaks.replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim()
}

const plainText = computed(() => stripHtml(props.text))
const preview = computed(() => props.clip ? plainText.value.trim().replace(/\r?\n[\t ]*(?:\r?\n[\t ]*)+/g, '\n') : plainText.value)

function measure() {
  const el = element.value
  overflowing.value = el !== null && el.scrollHeight > el.clientHeight + 1
}

let observer: ResizeObserver | undefined
onMounted(() => {
  measure()
  if (element.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure)
    observer.observe(element.value)
  }
})
onBeforeUnmount(() => observer?.disconnect())
watch(
  () => props.text,
  () => void nextTick(measure),
)

function open() {
  void openModal(TextModal, { props: { title: props.title, text: plainText.value } }).catch(() => undefined)
}
</script>

<template>
  <div>
    <p ref="element" class="line-clamp-4 whitespace-pre-line text-base leading-relaxed text-flixer-text/90" :class="{ 'clip-preview': clip }">{{ preview }}</p>
    <Button v-if="overflowing" type="button" class="mt-2 h-auto rounded-none border-0 bg-transparent p-0 text-sm font-semibold text-flixer-accent hover:bg-transparent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent" @click="open">{{ t('common.readMore') }}</Button>
  </div>
</template>

<style scoped>
.clip-preview {
  display: block;
  max-height: 3.25em;
  -webkit-line-clamp: unset;
}
</style>
