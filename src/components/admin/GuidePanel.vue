<script setup lang="ts">
import { Field, FieldLabel } from '@ui-sdk/vue/field'
import { Input } from '@ui-sdk/vue/input'
import { computed, onMounted, ref, watch } from 'vue'
import AdminSection from './AdminSection.vue'
import StatusPill from './StatusPill.vue'
import UiButton from '../ui/UiButton.vue'
import UiCheckbox from '../ui/UiCheckbox.vue'
import UiSelect from '../ui/UiSelect.vue'
import { useI18n } from 'vue-i18n'
import { createGuideSource, deleteGuideSource, getAdminGuide, refreshGuideSource, updateGuideChannels, updateGuideSettings, updateGuideSource, type AdminGuideData, type GuideSource } from '../../api/guide'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'

interface SourceDraft {
  name: string
  url: string
  enabled: boolean
  sortOrder: number
}

interface ChannelDraft {
  id: string
  enabled: boolean
  sortOrder: number
  iptvChannelId: string | null
}

const { t } = useI18n()
const sourceKindOptions = computed(() => [
  { value: 'epg', label: t('admin.guide.epg') },
  { value: 'iptv', label: t('admin.guide.iptv') },
])
const data = ref<AdminGuideData | null>(null)
const isLoading = ref(true)
const loadError = ref('')
const actionMessage = ref('')
const sourceDrafts = ref<Record<string, SourceDraft>>({})
const channelDrafts = ref<Record<string, ChannelDraft>>({})
const regionalMergeThresholdPercent = ref(65)
const sourceKind = ref<'epg' | 'iptv'>('epg')
const sourceName = ref('')
const sourceUrl = ref('')
const sourceBusy = ref('')
const sourceErrors = ref<Record<string, string>>({})
const busyAction = ref('')
const channelSaveError = ref('')
const settingsSaveError = ref('')
const channelSearch = ref('')
const channelPage = ref(1)
const channelPageSize = 25

const sortedChannels = computed(() => [...(data.value?.channels ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)))
const filteredChannels = computed(() => {
  const query = channelSearch.value.trim().toLowerCase()
  if (!query) return sortedChannels.value
  return sortedChannels.value.filter(
    (channel) =>
      channel.name.toLowerCase().includes(query)
      || channel.sourceName.toLowerCase().includes(query)
      || channel.id.toLowerCase().includes(query),
  )
})
const totalChannelPages = computed(() => Math.max(1, Math.ceil(filteredChannels.value.length / channelPageSize)))
const paginatedChannels = computed(() => {
  const start = (channelPage.value - 1) * channelPageSize
  return filteredChannels.value.slice(start, start + channelPageSize)
})
const channelRange = computed(() => {
  if (!filteredChannels.value.length) return { from: 0, to: 0 }
  const from = (channelPage.value - 1) * channelPageSize + 1
  const to = Math.min(filteredChannels.value.length, from + channelPageSize - 1)
  return { from, to }
})
const iptvMappingOptions = computed(() => [
  { value: '', label: t('admin.guide.automaticMapping') },
  ...(data.value?.iptvChannels ?? []).map((iptv) => ({
    value: iptv.id,
    label: `${iptv.sourceName} · ${iptv.name}${iptv.playable ? '' : ` · ${t('admin.guide.notPlayable')}`}`,
    disabled: !iptv.playable,
  })),
])

watch(channelSearch, () => {
  channelPage.value = 1
})

watch(totalChannelPages, (pages) => {
  if (channelPage.value > pages) channelPage.value = pages
})

function installData(value: AdminGuideData) {
  data.value = value
  sourceDrafts.value = Object.fromEntries(value.sources.map((source) => [source.id, { name: source.name, url: source.url, enabled: source.enabled, sortOrder: source.sortOrder }]))
  channelDrafts.value = Object.fromEntries(value.channels.map((channel) => [channel.id, { id: channel.id, enabled: channel.enabled, sortOrder: channel.sortOrder, iptvChannelId: channel.iptvChannelId }]))
  regionalMergeThresholdPercent.value = value.settings.regionalMergeThresholdPercent
}

async function load() {
  isLoading.value = true
  loadError.value = ''
  const [error, result] = await catchError(getAdminGuide())
  if (error) {
    loadError.value = describeRequestError(error, t('admin.guide.loadError'))
  } else {
    installData(result)
  }
  isLoading.value = false
}

async function addSource() {
  if (!sourceName.value.trim() || !sourceUrl.value.trim() || sourceBusy.value) return
  sourceBusy.value = 'new'
  sourceErrors.value = { ...sourceErrors.value, new: '' }
  const [error] = await catchError(createGuideSource({ kind: sourceKind.value, name: sourceName.value.trim(), url: sourceUrl.value.trim() }))
  if (error) {
    sourceErrors.value = { ...sourceErrors.value, new: describeRequestError(error, t('admin.guide.saveError')) }
  } else {
    sourceName.value = ''
    sourceUrl.value = ''
    actionMessage.value = t('admin.guide.sourceAdded')
    await load()
  }
  sourceBusy.value = ''
}

async function saveSource(source: GuideSource) {
  const draft = sourceDrafts.value[source.id]
  if (!draft || sourceBusy.value) return
  sourceBusy.value = source.id
  sourceErrors.value = { ...sourceErrors.value, [source.id]: '' }
  const [error] = await catchError(updateGuideSource(source.id, draft))
  if (error) {
    sourceErrors.value = { ...sourceErrors.value, [source.id]: describeRequestError(error, t('admin.guide.saveError')) }
  } else {
    actionMessage.value = t('admin.guide.sourceSaved')
    await load()
  }
  sourceBusy.value = ''
}

async function refreshSource(source: GuideSource) {
  if (sourceBusy.value) return
  sourceBusy.value = source.id
  sourceErrors.value = { ...sourceErrors.value, [source.id]: '' }
  const [error] = await catchError(refreshGuideSource(source.id))
  if (error) {
    sourceErrors.value = { ...sourceErrors.value, [source.id]: describeRequestError(error, t('admin.guide.refreshError')) }
  } else {
    actionMessage.value = t('admin.guide.sourceRefreshed')
    await load()
  }
  sourceBusy.value = ''
}

async function removeSource(source: GuideSource) {
  if (source.isDefault || sourceBusy.value || !window.confirm(t('admin.guide.confirmDelete', { name: source.name }))) return
  sourceBusy.value = source.id
  sourceErrors.value = { ...sourceErrors.value, [source.id]: '' }
  const [error] = await catchError(deleteGuideSource(source.id))
  if (error) {
    sourceErrors.value = { ...sourceErrors.value, [source.id]: describeRequestError(error, t('admin.guide.deleteError')) }
  } else {
    actionMessage.value = t('admin.guide.sourceDeleted')
    await load()
  }
  sourceBusy.value = ''
}

function setIptvChannel(channelId: string, value: string) {
  const draft = channelDrafts.value[channelId]
  if (draft) draft.iptvChannelId = value || null
}

async function saveChannels() {
  if (busyAction.value) return
  busyAction.value = 'channels'
  channelSaveError.value = ''
  const channels = Object.values(channelDrafts.value)
  const [error] = await catchError(updateGuideChannels(channels))
  if (error) {
    channelSaveError.value = describeRequestError(error, t('admin.guide.saveError'))
  } else {
    actionMessage.value = t('admin.guide.channelsSaved')
    await load()
  }
  busyAction.value = ''
}

async function saveSettings() {
  if (busyAction.value) return
  busyAction.value = 'settings'
  settingsSaveError.value = ''
  const [error] = await catchError(updateGuideSettings(regionalMergeThresholdPercent.value))
  if (error) {
    settingsSaveError.value = describeRequestError(error, t('admin.guide.saveError'))
  } else {
    actionMessage.value = t('admin.guide.settingsSaved')
    await load()
  }
  busyAction.value = ''
}

function channelMappingLabel(channelId: string | null): string {
  if (!channelId) return t('admin.guide.automaticMapping')
  const channel = data.value?.iptvChannels.find((entry) => entry.id === channelId)
  return channel ? `${channel.sourceName} · ${channel.name}` : t('admin.guide.unknownMapping')
}

onMounted(() => void load())
</script>

<template>
  <section class="space-y-6">
    <p class="sr-only" role="status" aria-live="polite">{{ actionMessage }}</p>
    <p v-if="loadError" role="alert" class="rounded-lg border border-red-400/30 bg-red-500/10 p-4 text-xs text-red-200">{{ loadError }}</p>

    <div v-if="isLoading && !data" class="admin-card rounded-xl p-8 text-xs text-flixer-muted" role="status">{{ t('admin.guide.loading') }}</div>
    <div v-else-if="data" class="space-y-6">
      <AdminSection :title="t('admin.guide.sourcesTitle')" :description="t('admin.guide.sourcesDescription')" icon="lucide:radio">
        <form class="grid gap-3 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 md:grid-cols-[9rem_minmax(10rem,1fr)_minmax(14rem,2fr)_auto]" @submit.prevent="addSource">
          <Field class="space-y-1 text-xs font-medium text-flixer-muted">
            <FieldLabel>{{ t('admin.guide.sourceKind') }}</FieldLabel>
            <UiSelect v-model="sourceKind" :options="sourceKindOptions" />
          </Field>
          <label class="space-y-1 text-xs font-medium text-flixer-muted">
            <span>{{ t('admin.guide.sourceName') }}</span>
            <Input v-model="sourceName" required maxlength="120" class="h-10 w-full rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-sm text-flixer-text outline-none focus:border-flixer-accent/60" :placeholder="t('admin.guide.namePlaceholder')" />
          </label>
          <label class="space-y-1 text-xs font-medium text-flixer-muted">
            <span>{{ t('admin.guide.sourceUrl') }}</span>
            <Input v-model="sourceUrl" required type="url" class="h-10 w-full rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 font-mono text-xs text-flixer-text outline-none focus:border-flixer-accent/60" :placeholder="t('admin.guide.urlPlaceholder')" />
          </label>
          <UiButton type="submit" variant="primary" size="sm" class="self-end" :disabled="sourceBusy === 'new'">{{ sourceBusy === 'new' ? t('admin.guide.adding') : t('admin.guide.addSource') }}</UiButton>
          <p v-if="sourceErrors.new" class="text-xs text-red-300 md:col-span-full" role="alert">{{ sourceErrors.new }}</p>
        </form>

        <p v-if="data.sources.length === 0" class="mt-4 rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('admin.guide.noSources') }}</p>
        <div class="mt-4 flex flex-col gap-3">
          <article
            v-for="source in data.sources"
            :key="source.id"
            class="space-y-3 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 transition hover:border-flixer-accent/40"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <StatusPill tone="accent">{{ t(`admin.guide.${source.kind}`) }}</StatusPill>
                <span class="text-xs text-flixer-muted">{{ t('admin.guide.sourceCounts', { channels: source.channelCount, programmes: source.programmeCount }) }}</span>
                <StatusPill v-if="source.isDefault" tone="neutral">{{ t('admin.guide.defaultSource') }}</StatusPill>
              </div>
              <UiCheckbox v-model="sourceDrafts[source.id].enabled" :label="t('admin.guide.enabled')" />
            </div>
            <div class="grid gap-3 md:grid-cols-[minmax(10rem,1fr)_minmax(14rem,2fr)_6rem]">
              <label class="space-y-1 text-xs font-medium text-flixer-muted">
                <span>{{ t('admin.guide.sourceName') }}</span>
                <Input v-model="sourceDrafts[source.id].name" maxlength="120" class="h-10 w-full rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-sm text-flixer-text outline-none focus:border-flixer-accent/60" />
              </label>
              <label class="space-y-1 text-xs font-medium text-flixer-muted">
                <span>{{ t('admin.guide.sourceUrl') }}</span>
                <Input v-model="sourceDrafts[source.id].url" type="url" class="h-10 w-full rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 font-mono text-xs text-flixer-text outline-none focus:border-flixer-accent/60" />
              </label>
              <label class="space-y-1 text-xs font-medium text-flixer-muted">
                <span>{{ t('admin.guide.sortOrder') }}</span>
                <Input :model-value="String(sourceDrafts[source.id].sortOrder)" type="number" min="0" class="h-10 w-full rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 font-mono text-sm text-flixer-text outline-none focus:border-flixer-accent/60" @update:model-value="sourceDrafts[source.id].sortOrder = Number($event)" />
              </label>
            </div>
            <div class="flex flex-wrap items-center gap-2 border-t border-flixer-border/40 pt-3">
              <UiButton type="button" variant="primary" size="xs" :disabled="sourceBusy !== ''" @click="saveSource(source)">{{ sourceBusy === source.id ? t('admin.guide.saving') : t('admin.guide.saveSource') }}</UiButton>
              <UiButton type="button" variant="secondary" size="xs" :disabled="sourceBusy !== ''" @click="refreshSource(source)">{{ sourceBusy === source.id ? t('admin.guide.refreshing') : t('admin.guide.refresh') }}</UiButton>
              <UiButton type="button" variant="danger" size="xs" :disabled="sourceBusy !== '' || source.isDefault" @click="removeSource(source)">{{ t('admin.guide.deleteSource') }}</UiButton>
              <span v-if="source.lastRefreshedAt" class="ml-auto text-xs text-flixer-muted">{{ t('admin.guide.lastRefreshed', { time: new Date(source.lastRefreshedAt).toLocaleString() }) }}</span>
            </div>
            <p v-if="source.lastError" class="rounded-lg border border-red-400/20 bg-red-500/10 p-3 text-xs text-red-200" role="alert">{{ source.lastError }}</p>
            <p v-if="sourceErrors[source.id]" class="text-xs text-red-300" role="alert">{{ sourceErrors[source.id] }}</p>
          </article>
        </div>
      </AdminSection>

      <AdminSection :title="t('admin.guide.channelsTitle')" :description="t('admin.guide.channelsDescription')" icon="lucide:tv">
        <template #actions>
          <UiButton type="button" variant="primary" size="xs" :disabled="busyAction !== ''" @click="saveChannels">{{ busyAction === 'channels' ? t('admin.guide.saving') : t('admin.guide.saveChannels') }}</UiButton>
        </template>
        <p v-if="channelSaveError" role="alert" class="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{{ channelSaveError }}</p>
        <template v-if="sortedChannels.length">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
            <Input
              v-model="channelSearch"
              type="search"
              class="h-9 w-full max-w-xs rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-xs text-flixer-text placeholder:text-flixer-muted/70 outline-none transition focus:border-flixer-accent/60"
              :placeholder="t('admin.guide.channelSearchPlaceholder')"
              :aria-label="t('admin.guide.channelSearchPlaceholder')"
            />
            <p class="text-xs text-flixer-muted">
              {{ t('admin.guide.channelShowing', { from: channelRange.from, to: channelRange.to, total: filteredChannels.length }) }}
            </p>
          </div>
          <div v-if="paginatedChannels.length" class="overflow-x-auto rounded-xl border border-flixer-border/70 bg-flixer-background/40">
            <table class="w-full min-w-[46rem] border-collapse text-left text-xs">
              <thead class="border-b border-flixer-border/60 bg-flixer-surface/50 text-[11px] uppercase tracking-wider text-flixer-muted">
                <tr>
                  <th class="px-4 py-2.5 font-semibold">{{ t('admin.guide.channelName') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('admin.guide.sourceName') }}</th>
                  <th class="px-3 py-2.5 font-semibold">{{ t('admin.guide.enabled') }}</th>
                  <th class="w-24 px-3 py-2.5 font-semibold">{{ t('admin.guide.sortOrder') }}</th>
                  <th class="min-w-64 px-4 py-2.5 font-semibold">{{ t('admin.guide.iptvMapping') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-flixer-border/40">
                <tr v-for="channel in paginatedChannels" :key="channel.id" class="transition hover:bg-white/[0.02]">
                  <td class="px-4 py-2.5">
                    <div class="flex items-center gap-2.5">
                      <img v-if="channel.icon" :src="channel.icon" alt="" class="size-8 rounded-lg bg-white/5 object-contain p-1" loading="lazy" />
                      <div class="min-w-0">
                        <p class="truncate font-semibold text-flixer-text">{{ channel.name }}</p>
                        <p class="truncate font-mono text-[11px] text-flixer-muted">{{ channel.id }}</p>
                      </div>
                    </div>
                  </td>
                  <td class="px-3 py-2.5 text-xs text-flixer-muted">{{ channel.sourceName }}</td>
                  <td class="px-3 py-2.5"><UiCheckbox v-model="channelDrafts[channel.id].enabled" :aria-label="t('admin.guide.enableChannel', { channel: channel.name })" /></td>
                  <td class="px-3 py-2.5"><Input :model-value="String(channelDrafts[channel.id].sortOrder)" type="number" min="0" class="h-9 w-20 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-2.5 font-mono text-xs text-flixer-text outline-none focus:border-flixer-accent/60" :aria-label="t('admin.guide.channelOrder', { channel: channel.name })" @update:model-value="channelDrafts[channel.id].sortOrder = Number($event)" /></td>
                  <td class="px-4 py-2.5">
                    <UiSelect
                      :model-value="channelDrafts[channel.id].iptvChannelId ?? ''"
                      :aria-label="t('admin.guide.mapChannel', { channel: channel.name })"
                      :options="iptvMappingOptions"
                      @update:model-value="setIptvChannel(channel.id, $event)"
                    />
                    <p v-if="!channel.iptvChannelId && channel.automaticIptvChannelId" class="mt-1 truncate text-[10px] text-flixer-muted">{{ t('admin.guide.automaticSuggestion', { name: channelMappingLabel(channel.automaticIptvChannelId) }) }}</p>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('admin.guide.noMatchingChannels') }}</p>
          <div v-if="totalChannelPages > 1" class="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-flixer-muted">
            <span>{{ t('admin.guide.channelPageOf', { page: channelPage, pages: totalChannelPages }) }}</span>
            <div class="flex items-center gap-2">
              <UiButton type="button" variant="secondary" size="xs" :disabled="channelPage <= 1" @click="channelPage -= 1">{{ t('admin.guide.previousPage') }}</UiButton>
              <UiButton type="button" variant="secondary" size="xs" :disabled="channelPage >= totalChannelPages" @click="channelPage += 1">{{ t('admin.guide.nextPage') }}</UiButton>
            </div>
          </div>
        </template>
        <p v-else class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('admin.guide.noChannels') }}</p>
      </AdminSection>

      <AdminSection :title="t('admin.guide.settingsTitle')" :description="t('admin.guide.settingsDescription')" icon="lucide:sliders-horizontal">
        <form class="flex flex-wrap items-end gap-3 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4" @submit.prevent="saveSettings">
          <label class="space-y-1 text-xs font-medium text-flixer-muted">
            <span>{{ t('admin.guide.regionalThreshold') }}</span>
            <Input :model-value="String(regionalMergeThresholdPercent)" type="number" min="1" max="100" required class="h-10 w-32 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 font-mono text-sm text-flixer-text outline-none focus:border-flixer-accent/60" @update:model-value="regionalMergeThresholdPercent = Number($event)" />
          </label>
          <span class="pb-2 text-sm text-flixer-muted">%</span>
          <UiButton type="submit" variant="primary" size="sm" :disabled="busyAction !== ''">{{ busyAction === 'settings' ? t('admin.guide.saving') : t('admin.guide.saveSettings') }}</UiButton>
        </form>
        <p v-if="settingsSaveError" role="alert" class="mt-3 text-xs text-red-300">{{ settingsSaveError }}</p>
      </AdminSection>
    </div>

    <UiButton v-if="loadError" type="button" variant="secondary" size="sm" @click="load">{{ t('admin.guide.retry') }}</UiButton>
  </section>
</template>
