<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import TextInput from '../../components/ui/TextInput.vue'
import AdvancedOptionsToggle from '../AdvancedOptionsToggle.vue'
import SetupNotice from '../SetupNotice.vue'
import StepFrame from '../StepFrame.vue'
import { applyStep, describeFailure, fetchSetupGate, testStep } from '../setupApi'
import { markSetupComplete } from '../setupGate'
import { useStepForm } from '../useStepForm'
import { catchError } from '../../utils/catchError'

const { t } = useI18n()
const router = useRouter()
const { wizard, verified, busy, message, fieldErrors, testResult, test, save, locked } = useStepForm('database')
const config = wizard.progress.value.config

const databaseUrl = ref(config.databaseUrl?.default || 'postgres://flixer:flixer@postgres:5432/flixer')
const environmentLocked = locked('databaseUrl')
const canContinue = computed(() => environmentLocked.value || verified.value)
watch(databaseUrl, () => (verified.value = false))
const waiting = ref(false)

// Advanced: Redis
const redisDefault = config.redisUrl?.default || 'redis://redis:6379'
const redisUrl = ref(config.redisUrl?.value || redisDefault)
const redisLocked = locked('redisUrl')
const redisTest = ref<{ ok: boolean; message: string } | null>(null)
const redisBusy = ref(false)

// Advanced: Services
const indexerUrl = ref(config.indexerUrl?.value || config.indexerUrl?.default || 'http://indexer:8092')
const streamerInternalUrl = ref(config.streamerInternalUrl?.value || config.streamerInternalUrl?.default || 'http://streamer:8091')
const meilisearchUrl = ref(config.meilisearchUrl?.value || config.meilisearchUrl?.default || 'http://meilisearch:7700')
const aiUrl = ref(config.aiUrl?.value || config.aiUrl?.default || 'http://ai:8094')
const streamerPublicUrl = ref(config.streamerPublicUrl?.value ?? '')
const servicesTest = ref<{ ok: boolean; message: string } | null>(null)
const servicesBusy = ref(false)

// Advanced: Secrets
const jwtSecret = ref('')
const appSecret = ref('')
const generateJwt = ref(false)
const generateApp = ref(false)

const advancedCustomizedCount = computed(() => {
  let count = 0
  if (redisUrl.value.trim() && redisUrl.value.trim() !== redisDefault) count += 1
  if (streamerPublicUrl.value.trim()) count += 1
  if (jwtSecret.value.trim() || generateJwt.value) count += 1
  if (appSecret.value.trim() || generateApp.value) count += 1
  return count
})

async function testRedisConnection(): Promise<boolean> {
  redisBusy.value = true
  redisTest.value = null
  try {
    const [err, res] = await catchError(testStep('redis', { redisUrl: redisUrl.value.trim() }))
    if (err) {
      redisTest.value = { ok: false, message: describeFailure(err, t('setup.connectionFailed')).message }
      return false
    }
    redisTest.value = { ok: res!.ok, message: res!.message ?? '' }
    return res!.ok
  } finally {
    redisBusy.value = false
  }
}

async function testServicesConnection(): Promise<boolean> {
  servicesBusy.value = true
  servicesTest.value = null
  try {
    const payload = {
      indexerUrl: indexerUrl.value.trim(),
      streamerInternalUrl: streamerInternalUrl.value.trim(),
      meilisearchUrl: meilisearchUrl.value.trim(),
      aiUrl: aiUrl.value.trim(),
      streamerPublicUrl: streamerPublicUrl.value.trim(),
    }
    const [err, res] = await catchError(testStep('services', payload))
    if (err) {
      servicesTest.value = { ok: false, message: describeFailure(err, t('setup.connectionFailed')).message }
      return false
    }
    servicesTest.value = { ok: res!.ok, message: res!.message ?? '' }
    return res!.ok
  } finally {
    servicesBusy.value = false
  }
}

async function saveAdvancedIfChanged(): Promise<boolean> {
  if (!redisLocked.value && redisUrl.value.trim() && (redisUrl.value.trim() !== redisDefault || config.redisUrl?.set)) {
    const [err] = await catchError(applyStep('redis', { redisUrl: redisUrl.value.trim() }))
    if (err) {
      message.value = describeFailure(err, t('setup.errors.generic')).message
      return false
    }
  }
  const hasCustomServices =
    indexerUrl.value.trim() !== (config.indexerUrl?.default || 'http://indexer:8092') ||
    streamerInternalUrl.value.trim() !== (config.streamerInternalUrl?.default || 'http://streamer:8091') ||
    meilisearchUrl.value.trim() !== (config.meilisearchUrl?.default || 'http://meilisearch:7700') ||
    aiUrl.value.trim() !== (config.aiUrl?.default || 'http://ai:8094') ||
    streamerPublicUrl.value.trim() !== ''
  if (hasCustomServices) {
    const [err] = await catchError(
      applyStep('services', {
        indexerUrl: indexerUrl.value.trim(),
        streamerInternalUrl: streamerInternalUrl.value.trim(),
        meilisearchUrl: meilisearchUrl.value.trim(),
        aiUrl: aiUrl.value.trim(),
        streamerPublicUrl: streamerPublicUrl.value.trim(),
      }),
    )
    if (err) {
      message.value = describeFailure(err, t('setup.errors.generic')).message
      return false
    }
  }
  const generate: string[] = []
  if (generateJwt.value && !jwtSecret.value.trim()) generate.push('jwtSecret')
  if (generateApp.value && !appSecret.value.trim()) generate.push('appSecret')
  if (jwtSecret.value.trim() || appSecret.value.trim() || generate.length > 0) {
    const payload: Record<string, unknown> = {}
    if (jwtSecret.value.trim()) payload.jwtSecret = jwtSecret.value.trim()
    if (appSecret.value.trim()) payload.appSecret = appSecret.value.trim()
    if (generate.length > 0) payload.generate = generate
    const [err] = await catchError(applyStep('secrets', payload))
    if (err) {
      message.value = describeFailure(err, t('setup.errors.generic')).message
      return false
    }
  }
  return true
}

async function submit(): Promise<boolean> {
  if (!(await saveAdvancedIfChanged())) return false
  if (!environmentLocked.value) {
    const values = { databaseUrl: databaseUrl.value.trim() }
    if (!(await test(values)) || !(await save(values))) return false
  }
  waiting.value = true
  try {
    const ready = await wizard.waitUntilReady()
    if (!ready) {
      message.value = t('setup.database.notReady')
      return false
    }
    if ((await fetchSetupGate()).kind === 'ready') {
      markSetupComplete()
      await router.replace({ name: 'login' })
      return false
    }
    return true
  } finally {
    waiting.value = false
  }
}

defineExpose({ submit, canContinue })
</script>

<template>
  <StepFrame :title="t('setup.database.title')" :description="t('setup.database.description')">
    <SetupNotice v-if="environmentLocked" kind="info">{{ t('setup.lockedByEnvironment') }}</SetupNotice>
    <form v-else class="flex flex-col gap-4" @submit.prevent="wizard.advance()">
      <TextInput v-model.trim="databaseUrl" name="flixer-database-url" :label="t('setup.database.url')" :hint="fieldErrors.databaseUrl || t('setup.database.hint')" placeholder="postgres://user:password@host:5432/flixer" autocomplete="off" data-1p-ignore data-lpignore="true" data-bwignore spellcheck="false" :disabled="busy" />
      <div class="flex flex-wrap items-center gap-3">
        <Button data-agent-hidden type="button" class="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-flixer-border bg-transparent px-4 text-sm font-semibold text-flixer-text transition hover:border-flixer-accent/60 hover:bg-white/5 disabled:opacity-60" :disabled="busy || !databaseUrl" @click="void test({ databaseUrl })">
          <Icon icon="lucide:plug-zap" class="size-4 shrink-0 text-flixer-accent" aria-hidden="true" />
          <span>{{ t('setup.testConnection') }}</span>
        </Button>
        <span v-if="testResult" class="inline-flex items-center gap-1.5 text-xs font-medium" :class="testResult.ok ? 'text-emerald-400' : 'text-rose-400'">
          <Icon :icon="testResult.ok ? 'lucide:check-circle-2' : 'lucide:alert-circle'" class="size-4" aria-hidden="true" />
          {{ testResult.ok ? t('setup.connectionOk') : testResult.message || t('setup.connectionFailed') }}
        </span>
      </div>
    </form>

    <AdvancedOptionsToggle :hint="t('setup.database.advancedHint')" :customized-count="advancedCustomizedCount">
      <!-- Redis -->
      <div class="flex flex-col gap-2.5">
        <h4 class="text-xs font-semibold tracking-wider text-flixer-muted uppercase">{{ t('setup.redis.title') }}</h4>
        <SetupNotice v-if="redisLocked" kind="info">{{ t('setup.lockedByEnvironment') }}</SetupNotice>
        <template v-else>
          <TextInput v-model.trim="redisUrl" name="flixer-redis-url" :label="t('setup.redis.url')" :hint="t('setup.redis.hint')" placeholder="redis://redis:6379" autocomplete="off" data-1p-ignore data-lpignore="true" data-bwignore spellcheck="false" :disabled="busy || redisBusy" />
          <div class="flex flex-wrap items-center gap-3">
            <Button type="button" class="h-8 rounded-lg border border-flixer-border bg-transparent px-3 text-xs font-semibold text-flixer-text transition hover:border-flixer-accent/60 hover:bg-white/5 disabled:opacity-60" :disabled="busy || redisBusy || !redisUrl" @click="void testRedisConnection()">
              {{ t('setup.testConnection') }}
            </Button>
            <span v-if="redisTest" class="text-xs font-medium" :class="redisTest.ok ? 'text-emerald-400' : 'text-rose-400'">
              {{ redisTest.ok ? t('setup.connectionOk') : redisTest.message || t('setup.connectionFailed') }}
            </span>
          </div>
        </template>
      </div>

      <!-- Services -->
      <div class="flex flex-col gap-3 border-t border-flixer-border/60 pt-4">
        <h4 class="text-xs font-semibold tracking-wider text-flixer-muted uppercase">{{ t('setup.services.title') }}</h4>
        <div class="grid gap-3 sm:grid-cols-2">
          <TextInput v-model.trim="indexerUrl" :label="t('setup.services.indexerUrl')" placeholder="http://indexer:8092" autocomplete="off" spellcheck="false" :disabled="busy || servicesBusy" />
          <TextInput v-model.trim="streamerInternalUrl" :label="t('setup.services.streamerInternalUrl')" placeholder="http://streamer:8091" autocomplete="off" spellcheck="false" :disabled="busy || servicesBusy" />
          <TextInput v-model.trim="meilisearchUrl" :label="t('setup.services.meilisearchUrl')" placeholder="http://meilisearch:7700" autocomplete="off" spellcheck="false" :disabled="busy || servicesBusy" />
          <TextInput v-model.trim="aiUrl" :label="t('setup.services.aiUrl')" placeholder="http://ai:8094" autocomplete="off" spellcheck="false" :disabled="busy || servicesBusy" />
        </div>
        <TextInput v-model.trim="streamerPublicUrl" :label="t('setup.services.streamerPublicUrl')" :hint="t('setup.services.streamerPublicHint')" placeholder="Leave empty to use this site's address" autocomplete="off" spellcheck="false" :disabled="busy || servicesBusy" />
        <div class="flex flex-wrap items-center gap-3">
          <Button type="button" class="h-8 rounded-lg border border-flixer-border bg-transparent px-3 text-xs font-semibold text-flixer-text transition hover:border-flixer-accent/60 hover:bg-white/5 disabled:opacity-60" :disabled="busy || servicesBusy" @click="void testServicesConnection()">
            {{ t('setup.services.testAll') }}
          </Button>
          <span v-if="servicesTest" class="text-xs font-medium" :class="servicesTest.ok ? 'text-emerald-400' : 'text-rose-400'">
            {{ servicesTest.ok ? t('setup.connectionOk') : servicesTest.message || t('setup.connectionFailed') }}
          </span>
        </div>
      </div>

      <!-- Secrets -->
      <div class="flex flex-col gap-3 border-t border-flixer-border/60 pt-4">
        <h4 class="text-xs font-semibold tracking-wider text-flixer-muted uppercase">{{ t('setup.secrets.title') }}</h4>
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="flex flex-col gap-1.5">
            <TextInput v-model="jwtSecret" type="password" name="flixer-jwt-secret" :label="t('setup.secrets.jwt')" :placeholder="generateJwt ? t('setup.secrets.willGenerate') : t('setup.secrets.keepExisting')" autocomplete="new-password" data-1p-ignore data-lpignore="true" data-bwignore :disabled="busy || generateJwt" />
            <label class="flex items-center gap-2 text-xs text-flixer-muted">
              <input v-model="generateJwt" type="checkbox" class="accent-flixer-primary" />
              {{ t('setup.secrets.generate') }}
            </label>
          </div>
          <div class="flex flex-col gap-1.5">
            <TextInput v-model="appSecret" type="password" name="flixer-app-secret" :label="t('setup.secrets.app')" :placeholder="generateApp ? t('setup.secrets.willGenerate') : t('setup.secrets.keepExisting')" autocomplete="new-password" data-1p-ignore data-lpignore="true" data-bwignore :disabled="busy || generateApp" />
            <label class="flex items-center gap-2 text-xs text-flixer-muted">
              <input v-model="generateApp" type="checkbox" class="accent-flixer-primary" />
              {{ t('setup.secrets.generate') }}
            </label>
          </div>
        </div>
      </div>
    </AdvancedOptionsToggle>

    <SetupNotice v-if="waiting" kind="info">{{ t('setup.database.starting') }}</SetupNotice>
    <SetupNotice v-if="message" kind="error">{{ message }}</SetupNotice>
  </StepFrame>
</template>
