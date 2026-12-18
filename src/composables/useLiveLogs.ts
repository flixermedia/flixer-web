import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { getAccessToken } from '../api'
import { useWsTunnel } from './useWsTunnel'

export interface LiveLogEntry {
  id: number
  time: string
  level: 'debug' | 'info' | 'warn' | 'error'
  app: string
  source: string
  message: string
  fields?: Record<string, unknown>
}

export type LiveLogStatus = 'connecting' | 'live' | 'disconnected' | 'unauthorized'

const MAX_ENTRIES = 1000

/** Streams backend logs over the shared `/api/v1/ws` tunnel. */
export function useLiveLogs() {
  const entries = shallowRef<LiveLogEntry[]>([])
  const status = ref<LiveLogStatus>('connecting')
  const paused = ref(false)
  const tunnel = useWsTunnel()
  let unsubscribeTunnel: (() => void) | null = null
  let pending: LiveLogEntry[] = []

  function append(items: LiveLogEntry[]) {
    if (paused.value) {
      pending = pending.concat(items).slice(-MAX_ENTRIES)
      return
    }
    entries.value = entries.value.concat(items).slice(-MAX_ENTRIES)
  }

  function connect() {
    if (!getAccessToken()) {
      status.value = 'unauthorized'
      return
    }
    status.value = 'connecting'
    unsubscribeTunnel?.()
    unsubscribeTunnel = tunnel.subscribe('logs', (data) => {
      const msg = data as { type?: string; entries?: LiveLogEntry[]; entry?: LiveLogEntry } | undefined
      if (!msg) return
      if (msg.type === 'snapshot') {
        status.value = 'live'
        pending = []
        entries.value = (msg.entries ?? []).slice(-MAX_ENTRIES)
      } else if (msg.type === 'log' && msg.entry) {
        append([msg.entry])
      }
    })
  }

  watch(tunnel.connected, (isConnected) => {
    if (!isConnected && status.value === 'live') status.value = 'disconnected'
  })

  function pause() {
    paused.value = true
  }

  function resume() {
    paused.value = false
    if (pending.length) {
      entries.value = entries.value.concat(pending).slice(-MAX_ENTRIES)
      pending = []
    }
  }

  function clear() {
    entries.value = []
    pending = []
  }

  onMounted(connect)
  onBeforeUnmount(() => {
    unsubscribeTunnel?.()
    unsubscribeTunnel = null
  })

  return { entries, status, paused, pause, resume, clear }
}
