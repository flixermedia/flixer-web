import type { App } from 'vue'
import type { SentryConfig } from 'flixer-api-client'
import { api } from './api'
import { catchError } from './utils/catchError'

const FETCH_TIMEOUT_MS = 60_000
const RETRY_DELAY_MS = 2_000
const REQUEST_TIMEOUT_MS = 5_000

async function fetchConfig(): Promise<SentryConfig | null> {
  const deadline = Date.now() + FETCH_TIMEOUT_MS
  const attempt = async (): Promise<SentryConfig | null> => {
    const [error, response] = await catchError(api.get<SentryConfig>('/sentry/config/web', { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }))
    if (!error) return response.data
    // flixer is unreachable; retry until the deadline.
    if (Date.now() + RETRY_DELAY_MS >= deadline) return null
    return new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS)).then(attempt)
  }
  return attempt()
}

/**
 * Starts Sentry when flixer says it is enabled. Waits up to 60 seconds for flixer in the
 * background, so the app is never blocked from starting; if flixer cannot be reached
 * Sentry simply stays disabled.
 */
export async function initMonitoring(app: App): Promise<void> {
  const config = await fetchConfig()
  if (!config?.enabled || !config.dsn) return
  const Sentry = await import('@sentry/vue')
  Sentry.init({
    dsn: config.dsn,
    environment: import.meta.env.MODE,
    integrations: (integrations) => [
      ...integrations.filter((integration) => integration.name !== 'Vue'),
      Sentry.captureConsoleIntegration({ levels: ['error'] }),
    ],
  })
  Sentry.attachErrorHandler(app)
}
