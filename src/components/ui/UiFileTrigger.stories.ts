import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { expect } from 'storybook/test'
import UiFileTrigger from './UiFileTrigger.vue'

const meta = {
  title: 'UI/UiFileTrigger',
  component: UiFileTrigger,
  tags: ['autodocs'],
  args: {
    label: 'Upload image',
    accept: 'image/*',
  },
} satisfies Meta<typeof UiFileTrigger>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Upload image' })).toBeInTheDocument()
  },
}
