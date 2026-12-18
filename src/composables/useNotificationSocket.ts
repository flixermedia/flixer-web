import { useWsTunnel } from './useWsTunnel'

const listeners = new Set<() => void>()
let unsubscribeTunnel: (() => void) | null = null

/** Subscribes to notification inbox changes; REST remains the source of notification data. */
export function onNotificationChange(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    unsubscribeTunnel = useWsTunnel().subscribe('notifications', (data) => {
      const msg = data as { type?: string } | undefined
      if (!msg || msg.type === 'ready' || msg.type === 'changed') {
        for (const cb of listeners) cb()
      }
    })
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    unsubscribeTunnel?.()
    unsubscribeTunnel = null
  }
}
