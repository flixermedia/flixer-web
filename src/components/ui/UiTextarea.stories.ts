import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import { expect, userEvent } from 'storybook/test'
import UiTextarea from './UiTextarea.vue'

const meta = {
  title: 'UI/UiTextarea',
  component: UiTextarea,
  tags: ['autodocs'],
  args: {
    label: 'Description',
    hint: 'Markdown supported.',
  },
  render: (args) => ({
    components: { UiTextarea },
    setup: () => ({ args, value: ref('') }),
    template: '<UiTextarea v-bind="args" v-model="value" placeholder="Write a note..." class="w-80" /><output data-testid="value">{{ value }}</output>',
  }),
} satisfies Meta<typeof UiTextarea>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    const textarea = canvas.getByRole('textbox', { name: 'Description' })
    await userEvent.type(textarea, 'Hello world')
    await expect(canvas.getByTestId('value')).toHaveTextContent('Hello world')
  },
}
