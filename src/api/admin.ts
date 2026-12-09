/** Administrative stream, user, API-key, and indexer operations. */
import { api, apiRequest } from './client'
import type { AdminActivityFilters, AdminActivityPage, AdminDevice, AdminOverview, AdminUser as ApiAdminUser, AdminUserChanges as ApiAdminUserChanges, ApiKeyInfo as BaseApiKeyInfo, CreatedApiKey as BaseCreatedApiKey, IndexerStatus, IndexerTask as ApiIndexerTask, IndexerTaskState, NewAdminUser, StreamSessionList, FlixerApiRouteBody, FlixerApiRouteData } from 'flixer-api-client'
export type { AdminActivityEntry, AdminActivityFilters, AdminActivityPage, AdminDevice, AdminOverview, IndexerQueueStats, IndexerScan, IndexerScanState, IndexerStatus, IndexerTaskState, NewAdminUser, StreamSession, StreamSessionList } from 'flixer-api-client'

export interface ApiKeyInfo extends BaseApiKeyInfo {
  scopes: string[]
  expiresAt: string | null
}

export interface CreatedApiKey extends BaseCreatedApiKey {
  scopes: string[]
  expiresAt: string | null
}

export interface ApiKeyScopeDefinition {
  id: string
  group: string
  label: string
  description: string
}

export interface ApiKeyScopePreset {
  id: string
  label: string
  description: string
  scopes: string[]
}

export interface ApiKeyScopesCatalog {
  scopes: ApiKeyScopeDefinition[]
  presets: ApiKeyScopePreset[]
}

import type { InviteDestinationType } from './invites'

export type OriginalAccess = 'inherit' | 'allow' | 'deny'

export interface AdminUserInvite {
  invitationId: string
  code: string
  serverType: InviteDestinationType
  serverName: string | null
  externalUserId: string | null
  externalEmail: string | null
  status: 'pending_payment' | 'pending_verification' | 'completed' | 'failed'
}

export type AdminUser = ApiAdminUser & {
  originalAccess?: OriginalAccess
  invited?: boolean
  invite?: AdminUserInvite | null
}
export type AdminUserChanges = ApiAdminUserChanges & { originalAccess?: OriginalAccess }

export type LibraryAccessMode = 'all' | 'selected'
export type BlockReason = 'library' | 'rating' | 'unrated' | 'tags'
export type RestrictedDisplay = 'hidden' | 'locked'

export interface ScheduleWindow {
  days: number[]
  from: string
  to: string
}

export interface AccessSchedule {
  timezone: string
  windows: ScheduleWindow[]
}

export interface AccessPolicy {
  libraryMode: LibraryAccessMode
  libraryIds: string[]
  maxAge: number | null
  blockUnrated: boolean
  allowedTags: string[]
  blockedTags: string[]
  schedule: AccessSchedule | null
  requireRequestApproval: boolean
  hasPin: boolean
}

/** A policy to save; `pin` is a new PIN, null to remove it, or left out to keep it. */
export type AccessPolicyChanges = Partial<Omit<AccessPolicy, 'hasPin'>> & { pin?: string | null }

export interface AccessOptions {
  ratings: Array<{ age: number; label: string; examples: string }>
  tags: string[]
}

export interface AccessPreview {
  libraries: Array<{ id: string; name: string; type: string; total: number; visible: number; hidden: boolean }>
  blocked: Array<{ id: string; title: string; type: string; year: number | null; reason: BlockReason }>
  schedule: { configured: boolean; allowedNow: boolean; nextAllowedAt: string | null }
}

export async function getAccessOptions(): Promise<AccessOptions> {
  return (await api.get<AccessOptions>('/admin/access/options')).data
}

export async function getUserAccess(id: string): Promise<AccessPolicy> {
  return (await api.get<AccessPolicy>(`/admin/access/users/${encodeURIComponent(id)}`)).data
}

export async function saveUserAccess(id: string, changes: AccessPolicyChanges): Promise<AccessPolicy> {
  return (await api.put<AccessPolicy>(`/admin/access/users/${encodeURIComponent(id)}`, changes)).data
}

/** What the user would see under `draft` (unsaved), or under their saved policy when it is empty. */
export async function previewUserAccess(id: string, draft: AccessPolicyChanges = {}): Promise<AccessPreview> {
  return (await api.post<AccessPreview>(`/admin/access/users/${encodeURIComponent(id)}/preview`, draft)).data
}

export type AdminScheduledTaskState = 'running' | 'queued' | 'completed' | 'failed' | 'cancelled' | 'never'

export type AiProfile = 'auto' | 'classic' | 'micro' | 'mini'

export type AiComputeMode = 'auto' | 'gpu' | 'cpu'
export type AiCudaVersion = 'auto' | 'cu121' | 'cu124' | 'cu126' | 'cu128' | 'latest'
export type AiKaraokeStemFormat = 'opus' | 'm4a' | 'mp3'
export type AiLyricsSyncModel = 'tiny' | 'base' | 'small' | 'medium' | 'large-v3'
export type AiLyricsSyncComputeType = 'auto' | 'float16' | 'int8'

export interface AiAdminConfiguration {
  enabled: boolean
  profile: AiProfile
  allowDownloads: boolean
  cacheRefreshIntervalMinutes: number
  karaokeEnabled?: boolean
  karaokeModel?: string
  karaokeCacheMaxGb?: number
  karaokeStemFormat?: AiKaraokeStemFormat
  karaokeIdleUnloadSeconds?: number
  lyricsSyncEnabled?: boolean
  lyricsSyncModel?: AiLyricsSyncModel
  lyricsSyncComputeType?: AiLyricsSyncComputeType
  lyricsSyncIdleUnloadSeconds?: number
  radioDjIdleUnloadSeconds?: number
  computeMode?: AiComputeMode
  gpuDeviceIndex?: number | null
  cpuThreads?: number
  cudaVersion?: AiCudaVersion
}

export interface AiActivityEvent {
  id: number
  timestamp: string
  level: string
  source?: string
  message: string
}

export interface AiGpuDeviceInfo {
  index: number
  name: string
  memoryMb: number | null
}

export interface AiGpuStatus {
  gpuDetected: boolean
  gpus?: AiGpuDeviceInfo[]
  cpuCores?: number
  driverCudaVersion?: string | null
  cudaVersion?: AiCudaVersion
  installedCudaVersion?: string | null
  computeMode?: AiComputeMode
  gpuDeviceIndex?: number | null
  cpuThreads?: number
  installed: boolean
  aiAllowed: boolean
  status: 'not_needed' | 'not_installed' | 'installing' | 'ready' | 'failed'
  progress: number
  stage: string
  error: string | null
  requiresRestart: boolean
}

export interface AiAdminStatus {
  configuration: AiAdminConfiguration
  available: boolean
  error?: string | null
  service: {
    enabled: boolean
    requestedProfile: string
    activeProfile: string
    modelReady: boolean
    loadingProfile: string | null
    downloadState: string
    fallbackReason: string | null
    allowDownloads: boolean
    availableMemoryBytes: number
    recommendationCache?: {
      entries: number
      refreshesInProgress: number
      refreshIntervalMinutes: number
      ttlSeconds?: number
      maxEntries?: number
    }
    radioDj?: {
      llamaCppAvailable: boolean
      modelFilePresent: boolean
      modelLoaded: boolean
      modelName: string
      idleUnloadSeconds?: number
    }
    radioTts?: {
      piperAvailable: boolean
      loadedVoices: string[]
    }
    karaoke?: {
      enabled: boolean
      model: string
      modelLoaded?: boolean
      stemFormat: string
      cacheMaxBytes: number
      cacheBytes: number
      cachedTracks: number
      activeJobs: number
    }
    lyricsSync?: {
      enabled?: boolean
      model: string
      computeType?: string
      idleUnloadSeconds?: number
      modelLoaded: boolean
      activeJobs: number
    }
    gpu?: AiGpuStatus
  } | null
  events: AiActivityEvent[]
  nextEventId: number
}

export interface AiCachedRecommendationItem {
  id: string
  title: string
  type: string | null
  score: number
  reason?: string | null
}

export interface AiCachedRecommendationSet {
  key: string
  items: AiCachedRecommendationItem[]
}

export interface AiRecommendationCacheUser {
  userId: string
  username: string
  displayName: string
  lastRefreshAt: string | null
  entries: AiCachedRecommendationSet[]
}

export async function getAiAdminStatus(): Promise<AiAdminStatus> {
  const response = await apiRequest<AiAdminStatus>({ method: 'GET', url: '/admin/ai/status' })
  return response.data
}

export async function getAiGpuStatus(): Promise<AiGpuStatus> {
  const response = await apiRequest<AiGpuStatus>({ method: 'GET', url: '/admin/ai/gpu/status' })
  return response.data
}

export async function installAiGpuLibs(): Promise<AiGpuStatus> {
  const response = await apiRequest<AiGpuStatus>({ method: 'POST', url: '/admin/ai/gpu/install' })
  return response.data
}

export async function getAiRecommendationCaches(): Promise<AiRecommendationCacheUser[]> {
  const response = await apiRequest<AiRecommendationCacheUser[]>({ method: 'GET', url: '/admin/ai/recommendations' })
  return response.data
}

export async function forceRefreshAiRecommendations(userId: string): Promise<{ items: Array<{ id: string; score: number; reason?: string | null }> }> {
  const response = await apiRequest<{ items: Array<{ id: string; score: number; reason?: string | null }> }>({
    method: 'POST',
    url: `/admin/ai/users/${encodeURIComponent(userId)}/recommendations/refresh`,
  })
  return response.data
}

export async function saveAiAdminConfiguration(configuration: AiAdminConfiguration): Promise<{ applied: boolean; configuration: AiAdminConfiguration }> {
  const response = await apiRequest<{ applied: boolean; configuration: AiAdminConfiguration }>({
    method: 'PUT',
    url: '/admin/ai/configuration',
    data: configuration,
  })
  return response.data
}

export async function retryAiModel(): Promise<void> {
  await apiRequest({ method: 'POST', url: '/admin/ai/retry' })
}

export async function downloadAiModel(target: 'radio_dj' | 'karaoke' | 'lyrics_sync' | 'recommender'): Promise<{ accepted: boolean; target: string }> {
  const response = await apiRequest<{ accepted: boolean; target: string }>({ method: 'POST', url: '/admin/ai/models/download', data: { target }, timeout: 180_000 })
  return response.data
}

export async function clearAiKaraokeCache(): Promise<{ cleared: boolean; removedTracks: number }> {
  const response = await apiRequest<{ cleared: boolean; removedTracks: number }>({ method: 'DELETE', url: '/admin/ai/karaoke/cache' })
  return response.data
}

export async function clearAiRecommendationCaches(): Promise<{ cleared: boolean }> {
  const response = await apiRequest<{ cleared: boolean }>({ method: 'POST', url: '/admin/ai/recommendations/clear' })
  return response.data
}

export interface AdminScheduledTask {
  id: string
  name: string
  category: string
  description: string
  enabled: boolean
  cron: string
  state: AdminScheduledTaskState
  lastRunAt: string | null
  lastError?: string
  progress?: number
}

export async function listAdminScheduledTasks(): Promise<AdminScheduledTask[]> {
  const response = await apiRequest<{ tasks: AdminScheduledTask[] }>({ method: 'GET', url: '/admin/scheduled-tasks' })
  return response.data.tasks
}

export async function saveAdminScheduledTaskSchedule(id: string, schedule: Pick<AdminScheduledTask, 'enabled' | 'cron'>): Promise<void> {
  await apiRequest({ method: 'PUT', url: `/admin/scheduled-tasks/${encodeURIComponent(id)}`, data: schedule })
}

export async function runAdminScheduledTask(id: string): Promise<void> {
  await apiRequest({ method: 'POST', url: `/admin/scheduled-tasks/${encodeURIComponent(id)}/run` })
}

export async function stopAdminScheduledTask(id: string): Promise<void> {
  await apiRequest({ method: 'POST', url: `/admin/scheduled-tasks/${encodeURIComponent(id)}/stop` })
}

export interface StreamerGpuDevice {
  index: number
  name: string
  vendor: string
  utilizationPct?: number
  encoderPct?: number
  decoderPct?: number
  memoryUsedMb?: number
  memoryTotalMb?: number
  temperatureC?: number
}

export interface StreamerGpuStatus {
  hwAccel: string
  enabled: boolean
  available: boolean
  reason?: string
  devices: StreamerGpuDevice[]
}

export type StreamerWithGpu = AdminOverview['server']['streamer'] & {
  gpu?: StreamerGpuStatus
}

export async function listStreamSessions(): Promise<StreamSessionList & { gpu?: StreamerGpuStatus }> {
  const response = await api.get<StreamSessionList>('/admin/streams')
  return response.data
}

export async function cancelStreamSession(id: string): Promise<void> {
  await api.delete(`/admin/streams/${encodeURIComponent(id)}`)
}

export interface TranscodeEncoderCapability {
  id: string
  codec: string
  compiled: boolean
  available: boolean
  reason?: string
}

export interface TranscodeGpuDevice {
  id: string
  name: string
  vendor: string
  hwAccel: string
}

export interface TranscodingCapabilities {
  reachable: boolean
  ffmpegAvailable: boolean
  ffmpegVersion?: string
  vaapiDevices: string[]
  selectedVaapiDevice?: string
  gpus?: TranscodeGpuDevice[]
  encoders: TranscodeEncoderCapability[]
  recommendedHwAccel: string
}

export interface TranscodingTestInput {
  hwAccel: string
  preset: string
  crf: number
  threads: number
  maxBitrateMbps: number
}

export interface TranscodingTestResult {
  ok: boolean
  hwAccel: string
  durationMs: number
  error?: string
}

export async function getTranscodingCapabilities(): Promise<TranscodingCapabilities> {
  const response = await api.get<TranscodingCapabilities>('/admin/streams/transcoding/capabilities')
  return response.data
}

export async function testTranscoding(input: TranscodingTestInput): Promise<TranscodingTestResult> {
  const response = await api.post<TranscodingTestResult>('/admin/streams/transcoding/test', input)
  return response.data
}

export async function getAdminActivity(filters: AdminActivityFilters): Promise<AdminActivityPage> {
  const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined && value !== ''))
  const response = await api.get<AdminActivityPage>('/admin/overview/activity', { params })
  return response.data
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const response = await api.get<AdminOverview>('/admin/overview')
  return response.data
}

export async function listDevices(): Promise<AdminDevice[]> {
  const response = await api.get<AdminDevice[]>('/admin/devices')
  return response.data
}

export async function signOutDevice(id: string): Promise<void> {
  await api.delete(`/admin/devices/${encodeURIComponent(id)}`)
}

export async function listAdminUsers(): Promise<AdminUser[]> {
  const response = await api.get<AdminUser[]>('/admin/users')
  return response.data
}

export async function createAdminUser(user: NewAdminUser): Promise<AdminUser> {
  const response = await api.post<AdminUser>('/admin/users', user)
  return response.data
}

export async function updateAdminUser(id: string, changes: AdminUserChanges): Promise<AdminUser> {
  const response = await api.patch<AdminUser>(`/admin/users/${encodeURIComponent(id)}`, changes)
  return response.data
}

export async function setAdminUserAvatar(id: string, file: File): Promise<AdminUser> {
  const body = new FormData()
  body.append('avatar', file)
  const response = await api.post<AdminUser>(`/admin/users/${encodeURIComponent(id)}/avatar`, body, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return response.data
}

export async function removeAdminUserAvatar(id: string): Promise<AdminUser> {
  const response = await api.delete<AdminUser>(`/admin/users/${encodeURIComponent(id)}/avatar`)
  return response.data
}

export async function setAdminUserPassword(id: string, password: string): Promise<void> {
  const request: FlixerApiRouteBody<'put', '/admin/users/{param}/password'> = { password }
  await api.put(`/admin/users/${encodeURIComponent(id)}/password`, request)
}

export async function revokeAdminUserSessions(id: string): Promise<FlixerApiRouteData<'delete', '/admin/users/{param}/sessions'>> {
  const response = await api.delete<FlixerApiRouteData<'delete', '/admin/users/{param}/sessions'>>(`/admin/users/${encodeURIComponent(id)}/sessions`)
  return response.data
}

export async function deleteAdminUser(id: string): Promise<void> {
  await api.delete(`/admin/users/${encodeURIComponent(id)}`)
}

export async function listApiKeys(): Promise<ApiKeyInfo[]> {
  const response = await api.get<ApiKeyInfo[]>('/admin/api-keys')
  return response.data
}

export async function listApiKeyScopes(): Promise<ApiKeyScopesCatalog> {
  const response = await api.get<ApiKeyScopesCatalog>('/admin/api-keys/scopes')
  return response.data
}

export async function createApiKey(input: string | { name: string; scopes?: string[]; expiresAt?: string | null }): Promise<CreatedApiKey> {
  const payload = typeof input === 'string' ? { name: input } : input
  const response = await api.post<CreatedApiKey>('/admin/api-keys', payload)
  return response.data
}

export async function updateApiKey(id: string, input: { name?: string; scopes?: string[]; expiresAt?: string | null }): Promise<ApiKeyInfo> {
  const response = await api.patch<ApiKeyInfo>(`/admin/api-keys/${encodeURIComponent(id)}`, input)
  return response.data
}

export async function revokeApiKey(id: string): Promise<void> {
  await api.delete(`/admin/api-keys/${encodeURIComponent(id)}`)
}

export interface MediaSearchTask {
  uid: number
  indexUid: string | null
  status: string
  type: string
  enqueuedAt: string
  startedAt: string | null
  finishedAt: string | null
  duration: string | null
  error: {
    message?: string
    code?: string
    type?: string
    link?: string
  } | null
}

export interface MediaSearchTaskDetails extends MediaSearchTask {
  details: Record<string, unknown> | null
}

export interface MediaSearchAdminStatus {
  enabled: boolean
  url: string
  customUrl: string
  urlSource: 'database' | 'environment' | 'default'
  apiKeyConfigured: boolean
  connected: boolean | null
  indexExists: boolean | null
  documentCount: number | null
  outboxPending: number
  outboxFailed: number
  lastOutboxError: string | null
  tasks: MediaSearchTask[]
  tasksError: string | null
  error: string | null
}

export async function getMediaSearchAdminStatus(): Promise<MediaSearchAdminStatus> {
  const response = await apiRequest<MediaSearchAdminStatus>({ method: 'GET', url: '/admin/search/status' })
  return response.data
}

export async function getMediaSearchTask(uid: number): Promise<MediaSearchTaskDetails> {
  const response = await apiRequest<MediaSearchTaskDetails>({
    method: 'GET',
    url: `/admin/search/tasks/${encodeURIComponent(uid)}`,
  })
  return response.data
}

export async function saveMediaSearchAdminSettings(settings: Pick<MediaSearchAdminStatus, 'enabled' | 'customUrl'>): Promise<MediaSearchAdminStatus> {
  const response = await apiRequest<MediaSearchAdminStatus>({
    method: 'PUT',
    url: '/admin/search/settings',
    data: {
      enabled: settings.enabled,
      url: settings.customUrl,
    },
  })
  return response.data
}

export async function rebuildMediaSearchIndex(): Promise<{ queued: boolean }> {
  const response = await apiRequest<{ queued: boolean }>({ method: 'POST', url: '/admin/search/rebuild' })
  return response.data
}

export async function resetMediaSearchIndex(): Promise<{ queued: boolean }> {
  const response = await apiRequest<{ queued: boolean }>({ method: 'POST', url: '/admin/search/reset' })
  return response.data
}

export interface DatabaseTransferStatus {
  state: 'idle' | 'running' | 'failed' | 'interrupted' | 'completed'
  phase: string
  message: string
  sourceLocked: boolean
  startedAt: string | null
  finishedAt: string | null
  currentDatabaseUrl: string | null
}

export async function getDatabaseTransferStatus(): Promise<DatabaseTransferStatus> {
  const response = await apiRequest<DatabaseTransferStatus>({ method: 'GET', url: '/admin/database-transfer' })
  return response.data
}

export async function startDatabaseTransfer(databaseUrl: string, replaceTarget = false): Promise<DatabaseTransferStatus> {
  const response = await apiRequest<DatabaseTransferStatus>({
    method: 'POST',
    url: '/admin/database-transfer',
    data: { databaseUrl, replaceTarget },
  })
  return response.data
}

export async function restoreDatabaseSourceWrites(): Promise<DatabaseTransferStatus> {
  const response = await apiRequest<DatabaseTransferStatus>({
    method: 'POST',
    url: '/admin/database-transfer/restore-writes',
  })
  return response.data
}

export const INDEXER_QUEUES = ['scan', 'identify', 'metadata', 'images', 'probe', 'refresh', 'trickplay', 'themes', 'lyrics', 'intro-movies', 'intro-episodes'] as const
export type IndexerQueueName = (typeof INDEXER_QUEUES)[number]
export const INDEXER_TASK_QUEUES = [...INDEXER_QUEUES, 'identify-priority', 'metadata-priority', 'images-priority', 'probe-priority', 'refresh-priority'] as const
export type IndexerTaskQueueName = (typeof INDEXER_TASK_QUEUES)[number]
export const INDEXER_TASK_STATES = ['pending', 'active', 'scheduled', 'retry', 'archived', 'completed'] as const
export type IndexerTask = Omit<ApiIndexerTask, 'queue'> & { queue: IndexerTaskQueueName }

function isIndexerTaskQueue(queue: string): queue is IndexerTaskQueueName {
  return INDEXER_TASK_QUEUES.some((knownQueue) => knownQueue === queue)
}

export async function getIndexerStatus(): Promise<IndexerStatus> {
  const response = await api.get<IndexerStatus>('/admin/indexer/status')
  return response.data
}

export interface ScanOptions {
  disableProviderLookups?: boolean
  requireCompleteMatch?: boolean
}

export async function scanMediaLibrary(id: string, force = false, trickplayOnly = false, jobs: string[] = [], options: ScanOptions = {}): Promise<void> {
  const request = {
    force,
    trickplayOnly,
    ...(options.disableProviderLookups ? { disableProviderLookups: true } : {}),
    ...(options.requireCompleteMatch ? { requireCompleteMatch: true } : {}),
    ...(jobs.length ? { jobs } : {}),
  }
  await api.post(`/admin/indexer/libraries/${encodeURIComponent(id)}/scan`, request)
}

export async function scanLibraryFolders(id: string, folders: Array<{ rootId: string; path: string }>, options: ScanOptions = {}): Promise<{ queued: boolean; alreadyQueued: boolean }> {
  const response = await api.post<{ queued: boolean; alreadyQueued: boolean }>(`/admin/indexer/libraries/${encodeURIComponent(id)}/scan`, {
    folders,
    ...(options.disableProviderLookups ? { disableProviderLookups: true } : {}),
    ...(options.requireCompleteMatch ? { requireCompleteMatch: true } : {}),
  })
  return response.data
}

export async function queueLibrarySegments(id: string, type: 'movie' | 'episode'): Promise<{ queued: number }> {
  const response = await api.post<{ queued: number }>(`/admin/indexer/libraries/${encodeURIComponent(id)}/segments`, { type })
  return response.data
}

export async function syncLibraryThemes(id: string): Promise<{ eligible: number; queued: number }> {
  const response = await api.post<{ eligible: number; queued: number }>('/themes/sync', { libraryId: id })
  return response.data
}

export async function listIndexerTasks(queue: IndexerTaskQueueName, state: IndexerTaskState, page = 1, size = 20): Promise<IndexerTask[]> {
  const params = { queue, state, page, size }
  const response = await api.get<{ tasks?: Array<Omit<ApiIndexerTask, 'queue'> & { queue: string }> }>('/admin/indexer/tasks', { params })
  return (response.data.tasks ?? []).map((task) => {
    if (!isIndexerTaskQueue(task.queue)) throw new Error(`Unknown indexer task queue "${task.queue}".`)
    return { ...task, queue: task.queue }
  })
}

export async function cancelIndexerTask(queue: IndexerTaskQueueName, id: string): Promise<void> {
  await api.post(`/admin/indexer/tasks/${queue}/${encodeURIComponent(id)}/cancel`)
}

export async function retryIndexerTask(queue: IndexerTaskQueueName, id: string): Promise<void> {
  await api.post(`/admin/indexer/tasks/${queue}/${encodeURIComponent(id)}/retry`)
}

export async function clearFailedIndexerTasks(queue: IndexerTaskQueueName): Promise<number> {
  const response = await api.post<FlixerApiRouteData<'post', '/admin/indexer/queues/{param}/clear-failed'>>(`/admin/indexer/queues/${queue}/clear-failed`, undefined, { timeout: 60_000 })
  return response.data.cleared ?? 0
}

export async function clearAllFailedIndexerTasks(): Promise<{
  cleared: number
  failures: Array<{ queue: IndexerQueueName; error: unknown }>
}> {
  const results = await Promise.allSettled(INDEXER_QUEUES.map((queue) => clearFailedIndexerTasks(queue)))
  return results.reduce(
    (result, outcome, index) => {
      if (outcome.status === 'fulfilled') {
        result.cleared += outcome.value
      } else {
        result.failures.push({ queue: INDEXER_QUEUES[index], error: outcome.reason })
      }
      return result
    },
    { cleared: 0, failures: [] as Array<{ queue: IndexerQueueName; error: unknown }> },
  )
}

export async function cancelActiveIndexerTasks(queue: IndexerTaskQueueName): Promise<number> {
  const response = await api.post<FlixerApiRouteData<'post', '/admin/indexer/queues/{param}/cancel-active'>>(`/admin/indexer/queues/${queue}/cancel-active`)
  return response.data.cancelled ?? 0
}

export async function clearAllPendingIndexerTasks(): Promise<{
  cleared: number
  failures: Array<{ queue: IndexerTaskQueueName; error: unknown }>
}> {
  const result = { cleared: 0, failures: [] as Array<{ queue: IndexerTaskQueueName; error: unknown }> }

  for (const queue of INDEXER_TASK_QUEUES) {
    const pending: IndexerTask[] = []
    let listingError: unknown
    let page = 1
    let tasks: IndexerTask[]

    try {
      do {
        tasks = await listIndexerTasks(queue, 'pending', page++, 100)
        pending.push(...tasks)
      } while (tasks.length === 100)
    } catch (error) {
      listingError = error
    }

    const cancellationErrors: unknown[] = []
    for (let offset = 0; offset < pending.length; offset += 5) {
      const outcomes = await Promise.allSettled(
        pending.slice(offset, offset + 5).map((task) => cancelIndexerTask(queue, task.id)),
      )
      for (const outcome of outcomes) {
        if (outcome.status === 'fulfilled') result.cleared++
        else cancellationErrors.push(outcome.reason)
      }
    }

    const error = listingError ?? cancellationErrors[0]
    if (error !== undefined) result.failures.push({ queue, error })
  }

  return result
}

export async function setIndexerQueuePaused(queue: IndexerTaskQueueName, paused: boolean): Promise<void> {
  await api.post(`/admin/indexer/queues/${queue}/${paused ? 'pause' : 'resume'}`)
}

export async function setIndexerConcurrency(concurrency: FlixerApiRouteBody<'put', '/admin/indexer/concurrency'>): Promise<IndexerStatus> {
  const response = await api.put<IndexerStatus>('/admin/indexer/concurrency', concurrency)
  return response.data
}
