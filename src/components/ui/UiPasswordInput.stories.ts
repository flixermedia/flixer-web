import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import { expect, userEvent } from 'storybook/test'
import UiPasswordInput from './UiPasswordInput.vue'

const meta = {
  title: 'UI/UiPasswordInput',
  component: UiPasswordInput,
  tags: ['autodocs'],
  args: {
    label: 'Password',
  },
  render: (args) => ({
    components: { UiPasswordInput },
    setup: () => ({ args, value: ref('') }),
    template: '<UiPasswordInput v-bind="args" v-model="value" placeholder="Enter password" class="w-80" /><output data-testid="value">{{ value }}</output>',
  }),
} satisfies Meta<typeof UiPasswordInput>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    const input = canvas.getByLabelText('Password')
    await expect(input).toHaveAttribute('type', 'password')
    await userEvent.type(input, 'secret123')
    await expect(canvas.getByTestId('value')).toHaveTextContent('secret123')
    await userEvent.click(canvas.getByRole('button', { name: 'Show password' }))
    await expect(input).toHaveAttribute('type', 'text')
  },
}
