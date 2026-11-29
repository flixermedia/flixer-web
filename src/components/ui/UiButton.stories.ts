import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { createAgent } from '@ui-sdk/vue/agent'
import { ref } from 'vue'
import { expect, userEvent } from 'storybook/test'
import UiButton from './UiButton.vue'

const meta = {
  title: 'UI/UiButton',
  component: UiButton,
  tags: ['autodocs'],
  args: {
    variant: 'primary',
    size: 'md',
    pill: false,
    loading: false,
    disabled: false,
  },
  render: (args) => ({
    components: { UiButton },
    setup: () => ({ args, clicks: ref(0) }),
    template: '<UiButton v-bind="args" @click="clicks++">Save changes</UiButton><output data-testid="clicks">{{ clicks }}</output>',
  }),
} satisfies Meta<typeof UiButton>

export default meta
type Story = StoryObj<typeof meta>

export const Primary: Story = {
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'Save changes' })
    await userEvent.click(button)
    await expect(canvas.getByTestId('clicks')).toHaveTextContent('1')
    const agent = createAgent()
    await expect(agent.snapshot().some((entry) => entry.component === 'button' && entry.label === 'Save changes')).toBe(true)
    const result = await agent.act({ steps: [{ ref: 'Save changes', action: 'press' }] })
    await expect(result.ok, result.error?.message).toBe(true)
    await expect(canvas.getByTestId('clicks')).toHaveTextContent('2')
  },
}

export const Variants: Story = {
  render: () => ({
    components: { UiButton },
    template: `
      <div class="flex flex-wrap items-center gap-2">
        <UiButton variant="primary">Primary</UiButton>
        <UiButton variant="accent">Accent</UiButton>
        <UiButton variant="secondary">Secondary</UiButton>
        <UiButton variant="outline">Outline</UiButton>
        <UiButton variant="ghost">Ghost</UiButton>
        <UiButton variant="danger">Danger</UiButton>
        <UiButton variant="secondary" size="icon-md" icon="lucide:settings" aria-label="Settings" />
        <UiButton variant="primary" loading>Saving</UiButton>
      </div>
    `,
  }),
}

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  },
}
