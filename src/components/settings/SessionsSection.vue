<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { Icon } from '@iconify/vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { listSessions, revokeSession, type AuthSession } from '../../api'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import ListSkeleton from '../ui/ListSkeleton.vue'

const { t, locale } = useI18n()
const sessions = ref<AuthSession[]>([])
const isLoading = ref(true)
const revokingId = ref<string | null>(null)
const revokingOthers = ref(false)

const otherSessions = computed(() => sessions.value.filter((session) => !session.current))

function formatTimestamp(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

async function load() {
  isLoading.value = true
  const [error, data] = await catchError(listSessions())
  if (error) {
    notify.error(describeRequestError(error, t('settings.sessions.loadFailed')))
  } else {
    sessions.value = data
  }
  isLoading.value = false
}

async function revoke(sessionId: string) {
  revokingId.value = sessionId
  const [error] = await catchError(revokeSession(sessionId))
  if (error) {
    notify.error(describeRequestError(error, t('settings.sessions.revokeFailed')))
  } else {
    sessions.value = sessions.value.filter((session) => session.id !== sessionId)
    notify.success(t('settings.sessions.revoked'))
  }
  revokingId.value = null
}

async function revokeAllOthers() {
  if (!otherSessions.value.length || revokingOthers.value) return
  revokingOthers.value = true
  const results = await Promise.all(otherSessions.value.map((session) => catchError(revokeSession(session.id))))
  const failedCount = results.filter(([error]) => Boolean(error)).length
  if (failedCount > 0) {
    notify.error(t('settings.sessions.revokeFailed'))
  } else {
    notify.success(t('settings.sessions.revokedOthers'))
  }
  await load()
  revokingOthers.value = false
}

onMounted(() => {
  void load()
})
</script>

<template>
  <section aria-labelledby="sessions-heading" class="space-y-6">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 id="sessions-heading" class="text-lg font-semibold text-white">{{ t('settings.sessions.title') }}</h2>
        <p class="mt-1 text-sm text-flixer-muted">{{ t('settings.sessions.description') }}</p>
      </div>
      <Button v-if="otherSessions.length > 0" type="button"
        class="inline-flex h-9 items-center gap-2 rounded border border-rose-400/35 bg-rose-400/10 px-3.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-400/20 disabled:cursor-wait disabled:opacity-60"
        :disabled="revokingOthers" @click="revokeAllOthers">
        <Icon icon="lucide:log-out" class="size-3.5" aria-hidden="true" />
        {{ t('settings.sessions.revokeOthers') }}
      </Button>
    </div>

    <ListSkeleton v-if="isLoading" />

    <ul v-else-if="sessions.length > 0" class="grid gap-3">
      <li v-for="session in sessions" :key="session.id"
        class="flex flex-wrap items-center justify-between gap-4 rounded border border-flixer-border bg-flixer-surface/60 p-4">
        <div class="flex min-w-0 items-start gap-3">
          <span class="grid size-9 shrink-0 place-items-center rounded border border-flixer-border bg-flixer-background/70 text-flixer-accent">
            <Icon :icon="session.current ? 'lucide:laptop' : 'lucide:smartphone'" class="size-4" aria-hidden="true" />
          </span>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <p class="truncate text-sm font-semibold text-flixer-text">{{ session.current ? t('settings.sessions.current') : t('settings.sessions.otherDevice') }}</p>
              <span v-if="session.current"
                class="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                {{ t('settings.sessions.currentBadge') }}
              </span>
            </div>
            <p class="mt-1 text-xs text-flixer-muted">
              {{ t('settings.sessions.signedInAt', { time: formatTimestamp(session.createdAt) }) }} · {{ t('settings.sessions.expiresAt', { time: formatTimestamp(session.expiresAt) }) }}
            </p>
          </div>
        </div>

        <Button v-if="!session.current" type="button"
          class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded border border-flixer-border bg-transparent px-3 text-xs font-medium text-flixer-text transition hover:border-rose-400/40 hover:bg-rose-400/10 hover:text-rose-200 disabled:cursor-wait disabled:opacity-60"
          :disabled="revokingId === session.id" @click="revoke(session.id)">
          <Icon icon="lucide:trash-2" class="size-3.5" aria-hidden="true" />
          {{ t('settings.sessions.revoke') }}
        </Button>
      </li>
    </ul>

    <p v-else class="rounded border border-flixer-border bg-flixer-surface/40 p-4 text-sm text-flixer-muted">
      {{ t('settings.sessions.empty') }}
    </p>
  </section>
</template>
