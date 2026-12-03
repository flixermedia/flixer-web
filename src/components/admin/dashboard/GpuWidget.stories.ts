import type { Meta, StoryObj } from '@storybook/vue3-vite'
import type { StreamerGpuStatus, StreamerWithGpu } from '../../../api'
import { adminOverview } from '../../../storybook/fixturesAdmin'
import GpuWidget from './GpuWidget.vue'

const withGpu = (gpu?: StreamerGpuStatus, reachable = true) => ({
  ...adminOverview,
  server: {
    ...adminOverview.server,
    streamer: {
      ...adminOverview.server.streamer,
      reachable,
      gpu,
    } as StreamerWithGpu,
  },
})

const meta = {
  title: 'Admin/Dashboard/GpuWidget',
  component: GpuWidget,
  tags: ['autodocs'],
  args: {
    overview: withGpu({
      hwAccel: 'nvenc',
      enabled: true,
      available: true,
      devices: [{ index: 0, name: 'Quadro P600', vendor: 'nvidia', utilizationPct: 42, encoderPct: 58, decoderPct: 12, memoryUsedMb: 640, memoryTotalMb: 2048, temperatureC: 54 }],
    }),
  },
  render: (args) => ({ components: { GpuWidget }, setup: () => ({ args }), template: '<div class="w-72"><GpuWidget v-bind="args" /></div>' }),
} satisfies Meta<typeof GpuWidget>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Disabled: Story = { args: { overview: withGpu({ hwAccel: 'none', enabled: false, available: false, devices: [] }) } }
export const TelemetryUnavailable: Story = {
  args: {
    overview: withGpu({
      hwAccel: 'nvenc',
      enabled: true,
      available: false,
      reason: "nvidia-smi is not available in the streamer container (enable the 'utility' NVIDIA driver capability)",
      devices: [],
    }),
  },
}
export const StreamerOffline: Story = { args: { overview: withGpu(undefined, false) } }
