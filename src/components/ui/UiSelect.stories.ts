import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import { expect, userEvent } from 'storybook/test'
import UiSelect from './UiSelect.vue'

const meta = {
  title: 'UI/UiSelect',
  component: UiSelect,
  tags: ['autodocs'],
  args: {
    label: 'Quality',
    options: [
      { value: 'auto', label: 'Auto' },
      { value: '1080p', label: '1080p' },
      { value: '720p', label: '720p' },
    ],
  },
  render: (args) => ({
    components: { UiSelect },
    setup: () => ({ args, selected: ref('auto') }),
    template: '<div class="w-64"><UiSelect v-bind="args" v-model="selected" /><output data-testid="selected">{{ selected }}</output></div>',
  }),
} satisfies Meta<typeof UiSelect>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole('combobox', { name: 'Quality' })
    await userEvent.click(trigger)
    const option = await canvas.findByRole('option', { name: '1080p' })
    await userEvent.click(option)
    await expect(canvas.getByTestId('selected')).toHaveTextContent('1080p')
  },
}

export const Small: Story = {
  args: { size: 'sm' },
}
