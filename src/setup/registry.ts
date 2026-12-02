import type { Component } from 'vue'
import type { SetupFlow, WizardFlow } from './setupApi'

export interface StepDefinition {
  /** Matches the server-side step id when the step saves something. */
  id: string
  titleKey: string
  icon: string
  optional?: boolean
  component: () => Promise<{ default: Component }>
}

/** Every step the wizard can show. Flows pick from this list; a step has no idea which flow it is in. */
export const STEPS: Record<string, StepDefinition> = {
  welcome: { id: 'welcome', titleKey: 'setup.steps.welcome', icon: 'lucide:sparkles', component: () => import('./steps/WelcomeStep.vue') },
  database: { id: 'database', titleKey: 'setup.steps.database', icon: 'lucide:database', component: () => import('./steps/DatabaseStep.vue') },
  admin: { id: 'admin', titleKey: 'setup.steps.admin', icon: 'lucide:shield-check', component: () => import('./steps/AdminStep.vue') },
  urls: { id: 'urls', titleKey: 'setup.steps.urls', icon: 'lucide:globe', component: () => import('./steps/UrlsStep.vue') },
  storage: { id: 'storage', titleKey: 'setup.steps.storage', icon: 'lucide:hard-drive', optional: true, component: () => import('./steps/StorageStep.vue') },
  libraries: { id: 'libraries', titleKey: 'setup.steps.libraries', icon: 'lucide:folder-heart', optional: true, component: () => import('./steps/LibrariesStep.vue') },
  providers: { id: 'providers', titleKey: 'setup.steps.providers', icon: 'lucide:plug', optional: true, component: () => import('./steps/ProvidersStep.vue') },
  transcoding: { id: 'transcoding', titleKey: 'setup.steps.transcoding', icon: 'lucide:clapperboard', optional: true, component: () => import('./steps/TranscodingStep.vue') },
  features: { id: 'features', titleKey: 'setup.steps.features', icon: 'lucide:blocks', optional: true, component: () => import('./steps/FeaturesStep.vue') },
  recovered: { id: 'recovered', titleKey: 'setup.steps.recovered', icon: 'lucide:check-circle-2', component: () => import('./steps/RecoveredStep.vue') },
  finish: { id: 'finish', titleKey: 'setup.steps.finish', icon: 'lucide:rocket', component: () => import('./steps/FinishStep.vue') },
}

const UNIFIED_STEPS = ['welcome', 'database', 'admin', 'urls', 'storage', 'libraries', 'providers', 'transcoding', 'features', 'finish']

/** Core steps that must be completed before jumping directly to Review & Finish. */
export const CORE_STEP_IDS = ['database', 'admin', 'urls'] as const

/** Unified setup flow (quick & advanced are merged with per-page Advanced Options toggles). */
export const FLOWS: Record<WizardFlow, string[]> = {
  quick: UNIFIED_STEPS,
  advanced: UNIFIED_STEPS,
  recovery: ['database', 'recovered'],
}

export function stepsFor(flow: WizardFlow): StepDefinition[] {
  return FLOWS[flow].map((id) => STEPS[id]).filter((step): step is StepDefinition => step !== undefined)
}

export const AVAILABLE_FLOWS: SetupFlow[] = ['quick']
