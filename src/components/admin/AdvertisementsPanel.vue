<script setup lang="ts">
import { openModal } from '@kolirt/vue-modal'
import { Input } from '@ui-sdk/vue/input'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { deleteAdvertisement, getAdvertisementSettings, listAdvertisements, saveAdvertisementSettings, type Advertisement, type AdvertisementSettings } from '../../api/advertisements'
import { confirmAction } from '../../composables/confirm'
import { notify } from '../../composables/notify'
import { describeRequestError } from '../../composables/useProfile'
import { catchError } from '../../utils/catchError'
import UiButton from '../ui/UiButton.vue'
import AdminSection from './AdminSection.vue'
import AdminToggle from './AdminToggle.vue'
import AdvertisementEditModal from './AdvertisementEditModal.vue'
import AdvertisementUploadModal from './AdvertisementUploadModal.vue'
import StatusPill from './StatusPill.vue'

const { t } = useI18n()
const ads = ref<Advertisement[]>([])
const settings = ref<AdvertisementSettings | null>(null)
const enabledCount = computed(() => ads.value.filter((ad) => ad.enabled).length)
const loading = ref(true)
const busy = ref(false)
const input = 'mt-1.5 w-full h-10 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-sm text-flixer-text outline-none transition placeholder:text-flixer-muted/70 focus:border-flixer-accent/60 disabled:opacity-60'

async function load() {
  const [error, result] = await catchError(Promise.all([listAdvertisements(), getAdvertisementSettings()]))
  if (error) notify.error(describeRequestError(error, t('advertisements.loadError')))
  else [ads.value, settings.value] = result
  loading.value = false
}
onMounted(load)

async function saveSettings() {
  if (!settings.value || busy.value) return
  busy.value = true
  const [error, result] = await catchError(saveAdvertisementSettings(settings.value))
  if (error) notify.error(describeRequestError(error, t('advertisements.saveError')))
  else { settings.value = result; notify.success(t('advertisements.saved')) }
  busy.value = false
}

async function choose(ad: Advertisement) {
  const [error, saved] = await catchError(openModal<Advertisement>(AdvertisementEditModal, { props: { ad } }))
  if (!error && saved) ads.value = ads.value.map((entry) => entry.id === saved.id ? saved : entry)
}

async function upload() {
  const [error, ad] = await catchError(openModal<Advertisement>(AdvertisementUploadModal))
  if (!error && ad) {
    ads.value.unshift(ad)
    void choose(ad)
  }
}

async function remove(ad: Advertisement) {
  if (busy.value || !(await confirmAction(t('advertisements.confirmDelete', { name: ad.name }), { danger: true }))) return
  busy.value = true
  const [error] = await catchError(deleteAdvertisement(ad.id))
  if (error) notify.error(describeRequestError(error, t('advertisements.deleteError')))
  else {
    ads.value = ads.value.filter((entry) => entry.id !== ad.id)
  }
  busy.value = false
}
</script>

<template>
  <div class="space-y-5">
    <div v-if="!loading && settings" class="grid gap-3 sm:grid-cols-3">
      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
        <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('advertisements.status') }}</p>
        <p class="mt-2"><StatusPill :tone="settings.enabled ? 'good' : 'neutral'">{{ settings.enabled ? t('advertisements.active') : t('advertisements.inactive') }}</StatusPill></p>
      </div>
      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
        <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('advertisements.catalog') }}</p>
        <p class="mt-2 font-mono text-2xl font-semibold text-flixer-text">{{ ads.length }}</p>
      </div>
      <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
        <p class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">{{ t('analytics.enabledAds') }}</p>
        <p class="mt-2 font-mono text-2xl font-semibold text-flixer-text">{{ enabledCount }}</p>
      </div>
    </div>

    <AdminSection :title="t('advertisements.title')" :description="t('advertisements.description')" icon="lucide:megaphone">
      <p v-if="loading" role="status" class="text-sm text-flixer-muted">{{ t('payments.loading') }}</p>
      <form v-else-if="settings" class="space-y-4 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4" @submit.prevent="saveSettings">
        <AdminToggle v-model="settings.enabled" :label="t('advertisements.enabled')" :description="t('advertisements.enabledHint')" />
        <div class="grid gap-4 border-t border-flixer-border/40 pt-4 sm:grid-cols-2">
          <label class="text-xs font-medium text-flixer-muted">{{ t('advertisements.minimumInterval') }}<Input :model-value="String(settings.minimumIntervalSeconds)" :class="input" type="number" min="0" max="86400" required @update:model-value="settings.minimumIntervalSeconds = Number($event)" /></label>
          <label class="text-xs font-medium text-flixer-muted">{{ t('advertisements.maxPerPlayback') }}<Input :model-value="String(settings.maxPerPlayback)" :class="input" type="number" min="0" max="100" required @update:model-value="settings.maxPerPlayback = Number($event)" /></label>
        </div>
        <div class="flex justify-end">
          <UiButton type="submit" variant="primary" size="sm" :disabled="busy">{{ t('common.save') }}</UiButton>
        </div>
      </form>
    </AdminSection>

    <AdminSection :title="t('advertisements.catalog')" :description="t('advertisements.catalogHint')" icon="lucide:list-video">
      <template #actions><UiButton type="button" variant="primary" size="xs" @click="upload">{{ t('advertisements.upload') }}</UiButton></template>
      <p v-if="!ads.length" class="rounded-xl border border-dashed border-flixer-border/70 p-6 text-center text-xs text-flixer-muted">{{ t('advertisements.empty') }}</p>
      <ul v-else class="grid gap-2.5">
        <li v-for="ad in ads" :key="ad.id" class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4 transition hover:border-flixer-border">
          <div>
            <div class="flex items-center gap-2">
              <p class="font-semibold text-flixer-text">{{ ad.name }}</p>
              <StatusPill :tone="ad.enabled ? 'good' : 'neutral'">{{ ad.enabled ? t('advertisements.active') : t('advertisements.inactive') }}</StatusPill>
            </div>
            <p class="mt-1 font-mono text-xs text-flixer-muted">{{ Math.ceil(ad.durationSeconds) }}s</p>
          </div>
          <div class="flex gap-2">
            <UiButton type="button" variant="secondary" size="xs" @click="choose(ad)">{{ t('payments.admin.edit') }}</UiButton>
            <UiButton type="button" variant="danger" size="xs" :disabled="busy" @click="remove(ad)">{{ t('common.delete') }}</UiButton>
          </div>
        </li>
      </ul>
    </AdminSection>
  </div>
</template>
