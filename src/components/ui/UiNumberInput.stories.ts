import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import { expect, userEvent } from 'storybook/test'
import UiNumberInput from './UiNumberInput.vue'

const meta = {
  title: 'UI/UiNumberInput',
  component: UiNumberInput,
  tags: ['autodocs'],
  args: {
    label: 'Port',
    min: 1,
    max: 65535,
    step: 1,
  },
  render: (args) => ({
    components: { UiNumberInput },
    setup: () => ({ args, value: ref<number | null>(8080) }),
    template: '<UiNumberInput v-bind="args" v-model="value" class="w-48" /><output data-testid="value">{{ value }}</output>',
  }),
} satisfies Meta<typeof UiNumberInput>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Increase' }))
    await expect(canvas.getByTestId('value')).toHaveTextContent('8081')
  },
}
