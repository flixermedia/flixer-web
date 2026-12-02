<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { stepsFor } from '../registry'
import SetupNotice from '../SetupNotice.vue'
import StepFrame from '../StepFrame.vue'
import { markSetupComplete } from '../setupGate'
import { clearRecoveryCode, completeSetup } from '../setupApi'
import { useStepForm } from '../useStepForm'

const { t } = useI18n()
const router = useRouter()
const { wizard, busy, message, run } = useStepForm('finish')

type SummaryStatus = 'configured' | 'skipped' | 'defaults' | 'missing'

const summary = computed(() => {
  const progress = wizard.progress.value
  const config = progress.config
  const allSteps = stepsFor(wizard.flow.value)
  const stepIndex = (id: string) => allSteps.findIndex((s) => s.id === id)

  const statusOf = (id: string, configured: boolean, optional = false): SummaryStatus => {
    if (wizard.skippedSteps.value.has(id)) return 'skipped'
    if (configured) return 'configured'
    return optional ? 'defaults' : 'missing'
  }

  return [
    {
      id: 'database',
      icon: 'lucide:database',
      label: t('setup.steps.database'),
      status: statusOf('database', config.databaseUrl?.set === true),
      index: stepIndex('database'),
    },
    {
      id: 'admin',
      icon: 'lucide:shield-check',
      label: t('setup.steps.admin'),
      status: statusOf('admin', progress.adminExists),
      index: stepIndex('admin'),
    },
    {
      id: 'urls',
      icon: 'lucide:globe',
      label: t('setup.steps.urls'),
      status: statusOf('urls', config.publicUrl?.set === true),
      index: stepIndex('urls'),
    },
    {
      id: 'libraries',
      icon: 'lucide:folder-heart',
      label: t('setup.steps.libraries'),
      status: statusOf('libraries', progress.completedSteps.includes('libraries'), true),
      index: stepIndex('libraries'),
    },
    {
      id: 'providers',
      icon: 'lucide:plug',
      label: t('setup.steps.providers'),
      status: statusOf('providers', progress.completedSteps.includes('providers'), true),
      index: stepIndex('providers'),
    },
    {
      id: 'transcoding',
      icon: 'lucide:clapperboard',
      label: t('setup.steps.transcoding'),
      status: statusOf('transcoding', progress.completedSteps.includes('transcoding'), true),
      index: stepIndex('transcoding'),
    },
    {
      id: 'features',
      icon: 'lucide:blocks',
      label: t('setup.steps.features'),
      status: statusOf('features', progress.completedSteps.includes('features'), true),
      index: stepIndex('features'),
    },
  ]
})

function badgeClass(status: SummaryStatus): string {
  switch (status) {
    case 'configured':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
    case 'skipped':
      return 'bg-flixer-border/40 text-flixer-muted border-flixer-border'
    case 'defaults':
      return 'bg-flixer-primary/15 text-flixer-accent border-flixer-accent/30'
    case 'missing':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30'
  }
}

async function submit(): Promise<boolean> {
  const done = await run(async () => {
    await completeSetup()
    return true
  })
  if (!done) return false
  clearRecoveryCode()
  markSetupComplete()
  await router.replace({ name: 'home' })
  return false
}

defineExpose({ submit })
</script>

<template>
  <StepFrame :title="t('setup.finish_.title')" :description="t('setup.finish_.description')">
    <div class="grid gap-3 sm:grid-cols-2" :aria-busy="busy">
      <div
        v-for="item in summary"
        :key="item.id"
        class="flex items-center justify-between gap-3 rounded-xl border border-flixer-border/80 bg-flixer-surface/60 p-4"
      >
        <div class="flex items-center gap-3 min-w-0">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-flixer-primary/15 text-flixer-accent">
            <Icon :icon="item.icon" class="size-4" aria-hidden="true" />
          </span>
          <div class="min-w-0">
            <p class="truncate text-sm font-semibold text-flixer-text">{{ item.label }}</p>
            <span class="mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold" :class="badgeClass(item.status)">
              {{ t(`setup.finish_.status.${item.status}`) }}
            </span>
          </div>
        </div>
        <button
          v-if="item.index >= 0"
          type="button"
          class="shrink-0 rounded-lg border border-flixer-border/80 px-2.5 py-1 text-xs font-semibold text-flixer-muted transition hover:border-flixer-accent/50 hover:text-flixer-text"
          @click="wizard.goToStep(item.index)"
        >
          {{ t('setup.edit') }}
        </button>
      </div>
    </div>
    <SetupNotice v-if="message" kind="error">{{ message }}</SetupNotice>
  </StepFrame>
</template>
