import { onBeforeUnmount, onMounted, ref } from 'vue'
import { catchError } from '../../../utils/catchError'

/** Loads a widget's data once on mount (and optionally every `intervalMs` if > 0); a failed refresh keeps the last data and sets `failed`. */
export function useWidgetData<T>(load: () => Promise<T>, intervalMs = 0) {
  const data = ref<T | null>(null)
  const failed = ref(false)
  let timer: ReturnType<typeof setInterval> | undefined

  async function refresh() {
    const [error, result] = await catchError(load())
    if (error) {
      console.error('[dashboard] widget failed to load', error)
      failed.value = true
    } else {
      data.value = result as never
      failed.value = false
    }
  }

  onMounted(() => {
    void refresh()
    if (intervalMs > 0) {
      timer = setInterval(() => void refresh(), intervalMs)
    }
  })
  onBeforeUnmount(() => clearInterval(timer))
  return { data, failed, refresh }
}
