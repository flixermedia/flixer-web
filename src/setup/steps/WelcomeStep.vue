<script setup lang="ts">
import { inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SetupNotice from '../SetupNotice.vue'
import StepFrame from '../StepFrame.vue'
import { describeFailure, setFlow } from '../setupApi'
import { WIZARD_KEY } from '../stepContract'
import { catchError } from '../../utils/catchError'

const { t } = useI18n()
const wizard = inject(WIZARD_KEY)!
const message = ref('')

const pillars = [
  { icon: 'lucide:database', titleKey: 'setup.welcome.pillars.core.title', descKey: 'setup.welcome.pillars.core.description' },
  { icon: 'lucide:sliders-horizontal', titleKey: 'setup.welcome.pillars.control.title', descKey: 'setup.welcome.pillars.control.description' },
  { icon: 'lucide:sparkles', titleKey: 'setup.welcome.pillars.optional.title', descKey: 'setup.welcome.pillars.optional.description' },
]

async function submit(): Promise<boolean> {
  message.value = ''
  const [flowError] = await catchError(setFlow('quick'))
  if (flowError) {
    message.value = describeFailure(flowError, t('setup.errors.generic')).message
    return false
  }
  wizard.chooseFlow('quick')
  const [refreshError] = await catchError(wizard.refresh())
  if (refreshError) {
    message.value = describeFailure(refreshError, t('setup.errors.generic')).message
    return false
  }
  return true
}

defineExpose({ submit })
</script>

<template>
  <StepFrame :title="t('setup.welcome.title')" :description="t('setup.welcome.description')">
    <div class="grid gap-3 sm:grid-cols-3">
      <div
        v-for="pillar in pillars"
        :key="pillar.titleKey"
        class="flex flex-col gap-2.5 rounded-xl border border-flixer-border/80 bg-flixer-surface/60 p-4"
      >
        <span class="flex size-9 items-center justify-center rounded-lg bg-flixer-primary/15 text-flixer-accent">
          <Icon :icon="pillar.icon" class="size-4.5" aria-hidden="true" />
        </span>
        <div>
          <h3 class="text-sm font-semibold text-flixer-text">{{ t(pillar.titleKey) }}</h3>
          <p class="mt-1 text-xs leading-5 text-flixer-muted">{{ t(pillar.descKey) }}</p>
        </div>
      </div>
    </div>

    <div class="flex items-start gap-3 rounded-xl border border-flixer-accent/25 bg-flixer-primary/10 px-4 py-3.5 text-xs leading-5 text-flixer-text/90">
      <Icon icon="lucide:info" class="mt-0.5 size-4 shrink-0 text-flixer-accent" aria-hidden="true" />
      <span>{{ t('setup.welcome.reassurance') }}</span>
    </div>

    <SetupNotice v-if="message" kind="error">{{ message }}</SetupNotice>
  </StepFrame>
</template>
