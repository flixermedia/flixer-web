import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { createAgent } from '@ui-sdk/vue/agent'
import { expect, mocked, userEvent, waitFor, within } from 'storybook/test'
import { getWebhookConfig, saveWebhookConfig } from '../../api/userWebhooks'
import UserWebhookSettings from './UserWebhookSettings.vue'

const meta = {
  title: 'Admin/Personal webhooks',
  component: UserWebhookSettings,
  beforeEach: () => {
    mocked(getWebhookConfig).mockResolvedValue({ enabled: false, audience: 'admins', allowedUrls: ['regex:https?://.*'] })
    mocked(saveWebhookConfig).mockClear()
    mocked(saveWebhookConfig).mockImplementation(async (config) => config)
  },
} satisfies Meta<typeof UserWebhookSettings>
export default meta
type Story = StoryObj<typeof meta>

export const Configure: Story = {
  play: async ({ canvas }) => {
    const urls = await canvas.findByLabelText('Allowed destination URLs or regex rules, one per line')
    expect(urls).toHaveValue('regex:https?://.*')
    await userEvent.clear(urls)
    await userEvent.type(urls, 'regex:https://.*\\.example\\.com/.*')
    await userEvent.click(canvas.getByRole('combobox', { name: 'Who can create webhooks' }))
    await userEvent.click(await within(document.body).findByRole('option', { name: 'All users' }))
    const result = await createAgent().act({ steps: [{ ref: 'Save webhook settings', action: 'press' }] })
    expect(result.ok).toBe(false)
    expect(result.error?.message).toContain('Needs a person')
    expect(saveWebhookConfig).not.toHaveBeenCalled()
    await userEvent.click(canvas.getByRole('button', { name: 'Save webhook settings' }))
    await waitFor(() => expect(saveWebhookConfig).toHaveBeenCalledWith({ enabled: false, audience: 'everyone', allowedUrls: ['regex:https://.*\\.example\\.com/.*'] }))
  },
}
