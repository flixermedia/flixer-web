<script setup lang="ts">
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from '@ui-sdk/vue/slider'

withDefaults(
  defineProps<{
    min?: number
    max?: number
    step?: number
    disabled?: boolean
    orientation?: 'horizontal' | 'vertical'
    ariaLabel?: string
    trackClass?: string
    indicatorClass?: string
    thumbClass?: string
  }>(),
  {
    min: 0,
    max: 100,
    step: 1,
    disabled: false,
    orientation: 'horizontal',
    trackClass: 'h-1.5 rounded-full bg-white/15',
    indicatorClass: 'bg-flixer-accent',
    thumbClass: 'size-3.5 border-0 bg-white shadow has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-flixer-accent',
  },
)

const emit = defineEmits<{
  commit: [value: number]
}>()

const model = defineModel<number>({ default: 0 })
</script>

<template>
  <Slider
    v-model:value="model"
    :min="min"
    :max="max"
    :step="step"
    :disabled="disabled"
    :orientation="orientation"
    :class="orientation === 'vertical' ? 'flex h-28 justify-center' : 'w-full min-w-0'"
    @value-commit="emit('commit', $event)"
  >
    <SliderControl :class="orientation === 'vertical' ? 'flex h-full w-5 cursor-pointer justify-center' : 'flex h-5 cursor-pointer items-center'">
      <SliderTrack :class="[orientation === 'vertical' ? 'h-full w-1.5 rounded-full bg-white/15' : 'w-full', orientation === 'horizontal' ? trackClass : '']">
        <SliderIndicator :class="indicatorClass" />
        <SliderThumb :aria-label="ariaLabel" :class="thumbClass" />
      </SliderTrack>
    </SliderControl>
  </Slider>
</template>
