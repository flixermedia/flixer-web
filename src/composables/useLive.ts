import { onBeforeUnmount, onMounted, ref, shallowRef, type Ref, type ShallowRef } from 'vue'
import { getAccessToken } from '../api'
import { useWsTunnel } from './useWsTunnel'

export type LiveTopic = 'overview' | 'streams' | 'devices' | 'indexer' | 'shares'
export type LiveStatus = 'connecting' | 'live' | 'disconnected' | 'unauthorized'

type Listener = (data: unknown) => void

/**
 * Shared live-topic multiplexer backed by the single `/api/v1/ws` tunnel.
 */
class LiveConnection {
  readonly status = ref<LiveStatus>('connecting')
  private readonly listeners = new Map<LiveTopic, Set<Listener>>()
  private readonly unsubs = new Map<LiveTopic, () => void>()
  private readonly latest = new Map<LiveTopic, unknown>()

  subscribe(topic: LiveTopic, listener: Listener): () => void {
    let set = this.listeners.get(topic)
    if (!set) {
      set = new Set()
      this.listeners.set(topic, set)
      if (!getAccessToken()) {
        this.status.value = 'unauthorized'
      } else {
        this.status.value = 'connecting'
        const unsub = useWsTunnel().subscribe(`live:${topic}`, (payload) => {
          this.status.value = 'live'
          const msg = payload as { data?: unknown } | undefined
          const data = msg && 'data' in msg ? msg.data : payload
          this.latest.set(topic, data)
          this.listeners.get(topic)?.forEach((cb) => cb(data))
        })
        this.unsubs.set(topic, unsub)
      }
    }
    set.add(listener)
    if (this.latest.has(topic)) listener(this.latest.get(topic))

    return () => {
      set.delete(listener)
      if (set.size > 0) return
      this.listeners.delete(topic)
      this.latest.delete(topic)
      this.unsubs.get(topic)?.()
      this.unsubs.delete(topic)
    }
  }
}

const connection = new LiveConnection()

export interface LiveTopicState<T> {
  data: ShallowRef<T | null>
  status: Ref<LiveStatus>
  /** Replaces the value right away, e.g. with a response that came back from a request. */
  set: (value: T) => void
}

/** Subscribes to a live topic for the lifetime of the calling component. */
export function useLiveTopic<T>(topic: LiveTopic): LiveTopicState<T> {
  const data = shallowRef<T | null>(null)
  let unsubscribe: (() => void) | undefined

  onMounted(() => {
    unsubscribe = connection.subscribe(topic, (value) => {
      data.value = value as T
    })
  })
  onBeforeUnmount(() => unsubscribe?.())

  return { data, status: connection.status, set: (value) => (data.value = value) }
}
