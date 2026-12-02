import { ref } from 'vue'
import { listSettings, updateSetting } from '../api'
import { catchError } from '../utils/catchError'

/** Loads current server settings into a reactive map and saves only changed or specified keys. */
export function useSettingsLoader() {
  const loaded = ref(false)
  const settingsMap = ref<Record<string, unknown>>({})

  async function fetchSettings(): Promise<Record<string, unknown>> {
    const [error, items] = await catchError(listSettings())
    if (!error && Array.isArray(items)) {
      const next: Record<string, unknown> = {}
      for (const item of items) {
        next[item.key] = item.value
      }
      settingsMap.value = next
      loaded.value = true
    }
    return settingsMap.value
  }

  async function saveSettings(entries: Record<string, unknown>): Promise<string | null> {
    for (const [key, value] of Object.entries(entries)) {
      const [error] = await catchError(updateSetting(key, value as never))
      if (error) {
        return error instanceof Error ? error.message : 'Failed to save settings.'
      }
    }
    return null
  }

  return { loaded, settingsMap, fetchSettings, saveSettings }
}
