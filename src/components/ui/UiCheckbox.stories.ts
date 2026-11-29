import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import { expect, userEvent } from 'storybook/test'
import UiCheckbox from './UiCheckbox.vue'

const meta = {
  title: 'UI/UiCheckbox',
  component: UiCheckbox,
  tags: ['autodocs'],
  args: {
    label: 'Enable notifications',
    description: 'Receive alerts for new messages.',
  },
  render: (args) => ({
    components: { UiCheckbox },
    setup: () => ({ args, checked: ref(false) }),
    template: '<UiCheckbox v-bind="args" v-model="checked" /><output data-testid="checked">{{ checked }}</output>',
  }),
} satisfies Meta<typeof UiCheckbox>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    const checkbox = canvas.getByRole('checkbox', { name: 'Enable notifications' })
    await expect(checkbox).not.toBeChecked()
    await userEvent.click(checkbox)
    await expect(checkbox).toBeChecked()
    await expect(canvas.getByTestId('checked')).toHaveTextContent('true')
  },
}
