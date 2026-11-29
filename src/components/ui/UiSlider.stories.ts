import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import { expect } from 'storybook/test'
import UiSlider from './UiSlider.vue'

const meta = {
  title: 'UI/UiSlider',
  component: UiSlider,
  tags: ['autodocs'],
  args: {
    min: 0,
    max: 100,
    step: 1,
    ariaLabel: 'Volume',
  },
  render: (args) => ({
    components: { UiSlider },
    setup: () => ({ args, value: ref(50) }),
    template: '<div class="w-64"><UiSlider v-bind="args" v-model="value" /><output data-testid="value">{{ value }}</output></div>',
  }),
} satisfies Meta<typeof UiSlider>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    const slider = canvas.getByRole('slider', { name: 'Volume' })
    await expect(slider).toHaveValue('50')
  },
}
