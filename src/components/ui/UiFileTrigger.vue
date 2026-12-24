<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { FileInput, FileInputTrigger } from '@ui-sdk/vue/file-input'

withDefaults(
  defineProps<{
    accept?: string
    multiple?: boolean
    disabled?: boolean
    label?: string
    icon?: string
    size?: 'sm' | 'md'
    unstyled?: boolean
  }>(),
  {
    multiple: false,
    disabled: false,
    label: 'Choose file',
    icon: 'lucide:upload',
    size: 'md',
    unstyled: false,
  },
)

const emit = defineEmits<{
  change: [files: File[]]
}>()

const model = defineModel<File[]>({ default: () => [] })

function onUpdate(files: File[]) {
  model.value = files
  emit('change', files)
}
</script>

<template>
  <FileInput
    :model-value="model"
    :accept="accept"
    :multiple="multiple"
    :disabled="disabled"
    class="inline-flex w-fit shrink-0"
    @update:model-value="onUpdate"
  >
    <FileInputTrigger
      :class="unstyled
        ? 'inline-flex w-fit shrink-0 cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:pointer-events-none disabled:opacity-50'
        : [
            'inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded border border-white/15 bg-white/10 text-xs font-semibold text-white transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:pointer-events-none disabled:opacity-50',
            size === 'sm' ? 'h-8 px-3' : 'h-9 px-3.5',
          ]"
    >
      <slot>
        <Icon :icon="icon" class="size-3.5" aria-hidden="true" />
        <span>{{ label }}</span>
      </slot>
    </FileInputTrigger>
  </FileInput>
</template>
