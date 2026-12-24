<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { availableLocales, localeName, setLocale } from '../../i18n'
import UiSelect from '../ui/UiSelect.vue'

const { t, locale } = useI18n()
const options = computed(() => availableLocales.map((code) => ({ code, name: localeName(code) })))
const selected = computed({
  get: () => locale.value,
  set: (code: string) => void setLocale(code),
})
</script>

<template>
  <section aria-labelledby="language-heading" class="space-y-6">
    <div>
      <h2 id="language-heading" class="text-lg font-semibold text-white">{{ t('settings.language.title') }}</h2>
      <p class="mt-1 text-sm text-flixer-muted">{{ t('settings.language.description') }}</p>
    </div>

    <div class="max-w-xl rounded-xl border border-flixer-border/70 bg-flixer-surface/45 p-5">
      <UiSelect
        v-model="selected"
        :label="t('settings.language.label')"
        :options="options.map((o) => ({ value: o.code, label: `${o.name} (${o.code})` }))"
      />
      <p class="mt-3 text-xs text-flixer-muted">
        {{ t('settings.language.help') }}
        <a href="https://hosted.weblate.org/projects/flixer/" target="_blank" rel="noopener" class="text-flixer-accent hover:underline">{{ t('settings.language.weblate') }}</a>
      </p>
    </div>
  </section>
</template>
