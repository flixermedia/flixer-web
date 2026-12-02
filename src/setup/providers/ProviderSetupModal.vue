<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from '@kolirt/vue-modal'
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AdminToggle from '../../components/admin/AdminToggle.vue'
import TextInput from '../../components/ui/TextInput.vue'
import UiButton from '../../components/ui/UiButton.vue'
import { catchError } from '../../utils/catchError'
import { describeFailure, verifyProviderKey } from '../setupApi'
import SetupNotice from '../SetupNotice.vue'

export interface ProviderSetupResult {
  apiKey: string
  appId?: string
  username?: string
  password?: string
  languages?: string[]
  autoFetch?: boolean
}

defineOptions({ modalGroup: 'default' })

const props = defineProps<{
  providerId: string
  title: string
  keyed: boolean
  optionalKey: boolean
  hasKey: boolean
  hasPassword?: boolean
  initialApiKey?: string
  initialAppId?: string
  initialUsername?: string
  initialPassword?: string
  initialLanguages?: string[]
  initialAutoFetch?: boolean
}>()

const { close, confirm } = useModalContext<ProviderSetupResult>()
const { t } = useI18n()

const docsModules = import.meta.glob('./docs/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

const apiKey = ref(props.initialApiKey ?? '')
const appId = ref(props.initialAppId ?? '')
const username = ref(props.initialUsername ?? '')
const password = ref(props.initialPassword ?? '')
const languages = ref((props.initialLanguages ?? []).join(', '))
const autoFetch = ref(props.initialAutoFetch !== false)
const verifying = ref(false)
const error = ref('')

const isOpenSubtitles = computed(() => props.providerId === 'opensubtitles')

const guideHtml = computed(() => {
  const raw = docsModules[`./docs/${props.providerId}.md`] ?? ''
  if (!raw) return ''
  const html = (marked.parse(raw, { async: false }) as string).replace(/<a\s+/g, '<a target="_blank" rel="noopener noreferrer" ')
  return DOMPurify.sanitize(html, { ADD_ATTR: ['target', 'rel'] })
})

async function save() {
  if (verifying.value) return
  error.value = ''
  const trimmedKey = apiKey.value.trim()
  if (props.keyed && !props.hasKey && !trimmedKey) {
    error.value = t('setup.providers.keyRequiredError')
    return
  }

  // Verify newly entered credentials (or OpenSubtitles login) before saving.
  const shouldVerify = Boolean(trimmedKey) || (isOpenSubtitles.value && Boolean(username.value.trim() && password.value))
  if (shouldVerify) {
    verifying.value = true
    try {
      const [reqErr, res] = await catchError(
        verifyProviderKey({
          providerId: props.providerId,
          apiKey: trimmedKey || undefined,
          ...(isOpenSubtitles.value ? { username: username.value.trim(), password: password.value } : {}),
        }),
      )
      if (reqErr) {
        error.value = describeFailure(reqErr, t('setup.providers.verifyFailed')).message
        return
      }
      if (!res?.ok) {
        error.value = res?.message || t('setup.providers.verifyFailed')
        return
      }
    } finally {
      verifying.value = false
    }
  }

  confirm({
    apiKey: trimmedKey,
    ...(props.providerId === 'lrclib' ? { appId: appId.value.trim() } : {}),
    ...(isOpenSubtitles.value
      ? {
          username: username.value.trim(),
          password: password.value,
          languages: languages.value.split(/[\s,]+/).filter(Boolean),
          autoFetch: autoFetch.value,
        }
      : {}),
  })
}
</script>

<template>
  <ModalRoot class="flex items-center justify-center p-4">
    <ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col rounded border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
      <header class="flixer-modal-header">
        <ModalTitle class="shrink-0 text-lg font-semibold">{{ t('setup.providers.configureTitle', { name: title }) }}</ModalTitle>
        <ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">
          {{ keyed ? t('setup.providers.keyRequiredDesc') : t('admin.indexer.optionalKeyDescription') }}
        </ModalDescription>
      </header>

      <form class="flixer-modal-form mt-5" @submit.prevent="save">
        <div class="flixer-modal-form-body gap-4">
          <div
            v-if="guideHtml"
            class="provider-docs rounded border border-flixer-border/80 bg-flixer-background/50 p-4 text-xs leading-6 text-flixer-muted"
            v-html="guideHtml"
          />

          <TextInput
            v-if="providerId === 'lrclib'"
            v-model.trim="appId"
            :name="`flixer-modal-${providerId}-appid`"
            label="App ID"
            placeholder="LRCLIB App ID"
            autocomplete="off"
            data-1p-ignore
            data-lpignore="true"
            data-bwignore
          />
          <TextInput
            v-model.trim="apiKey"
            type="password"
            :name="`flixer-modal-${providerId}-key`"
            :label="t('admin.indexer.apiKey')"
            :placeholder="hasKey ? '••••••••' : t('admin.indexer.apiKeyPlaceholder')"
            :hint="hasKey ? t('admin.indexer.keyStored') : undefined"
            autocomplete="new-password"
            data-1p-ignore
            data-lpignore="true"
            data-bwignore
          />

          <template v-if="isOpenSubtitles">
            <div class="grid gap-3 sm:grid-cols-2">
              <TextInput
                v-model.trim="username"
                name="flixer-modal-opensubtitles-username"
                :label="t('admin.indexer.subtitles.username')"
                autocomplete="off"
                data-1p-ignore
                data-lpignore="true"
                data-bwignore
              />
              <TextInput
                v-model="password"
                type="password"
                name="flixer-modal-opensubtitles-password"
                :label="t('admin.indexer.subtitles.password')"
                :placeholder="hasPassword ? '••••••••' : ''"
                :hint="t('admin.indexer.subtitles.loginHint')"
                autocomplete="new-password"
                data-1p-ignore
                data-lpignore="true"
                data-bwignore
              />
            </div>
            <TextInput
              v-model.trim="languages"
              name="flixer-modal-opensubtitles-languages"
              :label="t('admin.indexer.subtitles.languages')"
              :hint="t('admin.indexer.subtitles.languagesHint')"
              placeholder="en, es"
              autocomplete="off"
            />
            <AdminToggle v-model="autoFetch" :label="t('admin.indexer.subtitles.autoFetch')" :description="t('admin.indexer.subtitles.autoFetchHint')" />
          </template>

          <SetupNotice v-if="error" kind="error">{{ error }}</SetupNotice>
        </div>

        <div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          <UiButton variant="outline" size="lg" :disabled="verifying" @click="close()">{{ t('common.cancel') }}</UiButton>
          <UiButton type="submit" variant="primary" size="lg" :disabled="verifying">{{ verifying ? t('setup.providers.verifying') : t('common.save') }}</UiButton>
        </div>
      </form>
    </ModalContent>
  </ModalRoot>
</template>

<style scoped>
.provider-docs :deep(h3) {
  margin-bottom: 0.5rem;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--color-flixer-text);
}

.provider-docs :deep(ol),
.provider-docs :deep(ul) {
  padding-left: 1.25rem;
  list-style-position: outside;
}

.provider-docs :deep(ol) {
  list-style-type: decimal;
}

.provider-docs :deep(ul) {
  list-style-type: disc;
}

.provider-docs :deep(li + li) {
  margin-top: 0.25rem;
}

.provider-docs :deep(a) {
  color: var(--color-flixer-accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.provider-docs :deep(strong) {
  color: var(--color-flixer-text);
  font-weight: 600;
}

.provider-docs :deep(code) {
  border-radius: 0.25rem;
  background: color-mix(in srgb, var(--color-flixer-border) 50%, transparent);
  padding: 0.125rem 0.35rem;
  color: var(--color-flixer-text);
}
</style>
