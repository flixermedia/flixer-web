import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import { expect } from 'storybook/test'
import UiColorPicker from './UiColorPicker.vue'

const meta = {
  title: 'UI/UiColorPicker',
  component: UiColorPicker,
  tags: ['autodocs'],
  args: {
    label: 'Accent color',
  },
  render: (args) => ({
    components: { UiColorPicker },
    setup: () => ({ args, color: ref('#8b5cf6') }),
    template: '<div class="w-48"><UiColorPicker v-bind="args" v-model="color" /><output data-testid="color">{{ color }}</output></div>',
  }),
} satisfies Meta<typeof UiColorPicker>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    const input = canvas.getByRole('textbox', { name: 'Accent color' })
    await expect(input).toBeInTheDocument()
  },
}
