<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { openModal } from '@kolirt/vue-modal'
import { computed, defineAsyncComponent, onMounted, provide, ref, shallowReactive, watch, type ComponentPublicInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import axios from 'axios'
import { localeCountry, localeName } from '../i18n'
import 'flag-icons/css/flag-icons.min.css'
import logo from '../../resources/logo/flixer-logo.svg'
import { CORE_STEP_IDS, stepsFor } from './registry'
import RecoveryCodePrompt from './RecoveryCodePrompt.vue'
import { clearRecoveryCode, fetchSetupGate, getProgress, requestRecoveryKey, storedRecoveryCode, storeRecoveryCode, type SetupProgress, type WizardFlow } from './setupApi'
import { WIZARD_KEY, type StepHandle, type WizardContext } from './stepContract'
import { catchError } from '../utils/catchError'

const { t, locale } = useI18n()
const router = useRouter()

const progress = ref<SetupProgress | null>(null)
const flow = ref<WizardFlow>('quick')
const recovering = ref(false)
const needCode = ref(false)
const codeMessage = ref('')
const loadError = ref<'locked' | 'failed' | null>(null)
const lockedMessage = ref('')
const keyRequested = ref(false)
const index = ref(0)
const reached = ref(0)
const submitting = ref(false)
const skippedSteps = ref<Set<string>>(new Set())
const handles = shallowReactive(new Map<number, StepHandle>())

const steps = computed(() => stepsFor(flow.value))
const components = computed(() => steps.value.map((step) => defineAsyncComponent(step.component)))
const compact = computed(() => needCode.value || loadError.value !== null)
const currentStep = computed(() => steps.value[index.value])
const isLast = computed(() => index.value === steps.value.length - 1)
const canContinue = computed(() => handles.get(index.value)?.canContinue !== false)

const coreComplete = computed(() => {
  const current = progress.value
  if (!current) return false
  return CORE_STEP_IDS.every((id) => isDone(id, current))
})

function isDone(id: string, current: SetupProgress): boolean {
  if (recovering.value) return false
  if (id === 'welcome') return current.state !== 'not_started'
  if (id === 'admin') return current.adminExists
  return current.completedSteps.includes(id)
}

function isStepDone(id: string): boolean {
  if (!progress.value) return false
  if (skippedSteps.value.has(id)) return false
  return isDone(id, progress.value)
}

function canJumpTo(i: number): boolean {
  if (submitting.value) return false
  if (i <= reached.value) return true
  const target = steps.value[i]
  if (!target) return false
  return target.id === 'finish' && coreComplete.value
}

function goToStep(i: number): void {
  if (i >= 0 && i < steps.value.length && canJumpTo(i)) {
    index.value = i
    reached.value = Math.max(reached.value, i)
  }
}

function markSkipped(id: string): void {
  const next = new Set(skippedSteps.value)
  next.add(id)
  skippedSteps.value = next
}

function clearSkipped(id: string): void {
  if (!skippedSteps.value.has(id)) return
  const next = new Set(skippedSteps.value)
  next.delete(id)
  skippedSteps.value = next
}

/** Resume at the first step the server does not consider done, so a refresh or a second browser carries on where setup stopped. */
function firstIncomplete(current: SetupProgress, chosen: WizardFlow): number {
  const found = stepsFor(chosen).findIndex((step) => step.id === 'finish' || step.id === 'recovered' || !isDone(step.id, current))
  return found === -1 ? 0 : found
}

async function load(): Promise<void> {
  loadError.value = null
  needCode.value = false
  const gate = await fetchSetupGate()
  recovering.value = gate.kind === 'setup' && gate.status.state === 'recovery_required'
  if (recovering.value && !storedRecoveryCode()) {
    needCode.value = true
    return
  }
  const [error, result] = await catchError(getProgress())
  if (error) {
    if (axios.isAxiosError(error) && (error.response?.status === 403 || error.response?.status === 429)) {
      loadError.value = 'locked'
      const body = error.response.data as { error?: unknown } | undefined
      lockedMessage.value = typeof body?.error === 'string' ? body.error : ''
    } else {
      loadError.value = 'failed'
    }
    return
  }
  progress.value = result
  flow.value = recovering.value ? 'recovery' : result.flow
  index.value = reached.value = firstIncomplete(result, flow.value)
}

async function submitCode(code: string): Promise<void> {
  storeRecoveryCode(code)
  codeMessage.value = ''
  await load()
  if (loadError.value === 'locked') {
    clearRecoveryCode()
    codeMessage.value = lockedMessage.value
    loadError.value = null
    needCode.value = true
  }
}

async function useRecoveryKey(): Promise<void> {
  codeMessage.value = ''
  await catchError(requestRecoveryKey())
  keyRequested.value = true
  loadError.value = null
  needCode.value = true
}

async function refresh(): Promise<void> {
  const [error, result] = await catchError(getProgress())
  if (error) return
  progress.value = result
}

async function waitUntilReady(): Promise<boolean> {
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) {
    const gate = await fetchSetupGate()
    if (gate.kind === 'ready' || (gate.kind === 'setup' && gate.status.mode === 'ready' && gate.status.database === 'ok')) return true
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  return false
}

async function advance(): Promise<void> {
  if (submitting.value) return
  submitting.value = true
  try {
    const ok = await handles.get(index.value)?.submit()
    if (ok && index.value < steps.value.length - 1) {
      if (currentStep.value) clearSkipped(currentStep.value.id)
      index.value += 1
      reached.value = Math.max(reached.value, index.value)
    }
  } finally {
    submitting.value = false
  }
}

async function skip(): Promise<void> {
  if (submitting.value || !currentStep.value?.optional) return
  submitting.value = true
  try {
    const handle = handles.get(index.value)
    const ok = handle?.skip ? await handle.skip() : true
    if (ok && index.value < steps.value.length - 1) {
      markSkipped(currentStep.value.id)
      index.value += 1
      reached.value = Math.max(reached.value, index.value)
    }
  } finally {
    submitting.value = false
  }
}

function back(): void {
  if (index.value > 0 && !submitting.value) index.value -= 1
}

function setHandle(i: number, instance: Element | ComponentPublicInstance | null): void {
  if (instance && 'submit' in instance) handles.set(i, instance as unknown as StepHandle)
  else handles.delete(i)
}

const context: WizardContext = {
  progress: computed(() => progress.value as SetupProgress) as unknown as WizardContext['progress'],
  flow,
  skippedSteps,
  refresh,
  chooseFlow: (next) => {
    flow.value = next
  },
  waitUntilReady,
  advance,
  skip,
  goToStep,
  markSkipped,
  clearSkipped,
}
provide(WIZARD_KEY, context)

const panes = ref<HTMLElement[]>([])
watch(index, async () => {
  await Promise.resolve()
  panes.value[index.value]?.querySelector<HTMLElement>('input, button, [tabindex]')?.focus({ preventScroll: true })
})

async function openLanguage(): Promise<void> {
  const { default: LanguageModal } = await import('../components/ui/LanguageModal.vue')
  void openModal(LanguageModal).catch(() => undefined)
}

onMounted(load)
</script>

<template>
  <main data-agent-hidden class="login-background fixed inset-0 flex items-center justify-center overflow-hidden text-flixer-text md:p-6 lg:p-10" :aria-label="t('setup.title')">
    <div
      class="relative flex h-full w-full flex-col overflow-hidden bg-flixer-background/95 backdrop-blur-xl md:flex-row md:rounded-2xl md:border md:border-flixer-border/80 md:bg-flixer-surface/90 md:shadow-2xl md:shadow-black/70"
      :class="compact ? 'md:h-auto md:max-w-md md:flex-col' : 'md:h-[min(50rem,94vh)] md:max-w-5xl'"
    >
      <!-- Desktop Sidebar -->
      <aside v-if="!compact && progress && steps.length > 1" class="hidden w-72 shrink-0 flex-col justify-between border-r border-flixer-border/70 bg-flixer-background/50 p-6 md:flex">
        <div class="flex flex-col gap-6">
          <div class="flex items-center justify-between px-1">
            <img :src="logo" alt="Flixer" class="h-8 w-auto" />
          </div>

          <nav :aria-label="t('setup.progress')">
            <ol class="flex flex-col gap-1.5">
              <li v-for="(step, i) in steps" :key="step.id" :aria-current="i === index ? 'step' : undefined">
                <button
                  type="button"
                  :disabled="!canJumpTo(i)"
                  class="group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:cursor-default disabled:opacity-50"
                  :class="
                    i === index
                      ? 'bg-flixer-primary/15 text-flixer-text ring-1 ring-flixer-accent/40'
                      : canJumpTo(i)
                        ? 'text-flixer-muted hover:bg-white/5 hover:text-flixer-text'
                        : 'text-flixer-muted'
                  "
                  @click="goToStep(i)"
                >
                  <span
                    class="flex size-7 shrink-0 items-center justify-center rounded-md text-xs font-semibold transition-colors"
                    :class="
                      i === index
                        ? 'bg-flixer-primary text-white shadow-sm shadow-flixer-primary/40'
                        : isStepDone(step.id)
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : skippedSteps.has(step.id)
                            ? 'bg-flixer-border/50 text-flixer-muted'
                            : 'bg-flixer-surface text-flixer-muted border border-flixer-border/70'
                    "
                  >
                    <Icon v-if="isStepDone(step.id) && i !== index" icon="lucide:check" class="size-3.5" aria-hidden="true" />
                    <Icon v-else :icon="step.icon" class="size-3.5" aria-hidden="true" />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-sm font-medium">{{ t(step.titleKey) }}</span>
                    <span v-if="skippedSteps.has(step.id)" class="block text-[11px] text-flixer-muted">{{ t('setup.skipped') }}</span>
                    <span v-else-if="step.optional && !isStepDone(step.id)" class="block text-[11px] text-flixer-muted/80">{{ t('setup.optional') }}</span>
                  </span>
                </button>
              </li>
            </ol>
          </nav>
        </div>

        <div class="border-t border-flixer-border/60 pt-4">
          <Button type="button" class="flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-flixer-border/80 bg-flixer-surface/60 px-3 text-xs font-semibold text-flixer-text transition hover:border-flixer-accent/40 hover:bg-flixer-surface focus-visible:outline-2 focus-visible:outline-flixer-accent" :aria-label="t('languageModal.title')" @click="openLanguage">
            <span class="flex items-center gap-2">
              <span v-if="localeCountry(locale)" class="fi rounded" :class="`fi-${localeCountry(locale)}`" aria-hidden="true"></span>
              <Icon v-else icon="lucide:globe" class="size-4" aria-hidden="true" />
              {{ localeName(locale) }}
            </span>
            <Icon icon="lucide:chevrons-up-down" class="size-3.5 text-flixer-muted" aria-hidden="true" />
          </Button>
        </div>
      </aside>

      <!-- Main Column -->
      <div class="flex min-h-0 min-w-0 flex-1 flex-col">
        <!-- Mobile / Compact Header -->
        <header class="relative flex shrink-0 flex-col gap-3 border-b border-flixer-border/60 px-6 py-4 sm:px-8" :class="compact ? '' : 'md:hidden'">
          <div class="flex items-center justify-between gap-3">
            <img :src="logo" alt="Flixer" class="h-7 w-auto" />
            <Button v-if="progress" type="button" class="flex h-8 items-center gap-2 rounded-lg border border-flixer-border bg-transparent px-2.5 text-xs font-semibold text-flixer-text transition hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-flixer-accent" :aria-label="t('languageModal.title')" @click="openLanguage">
              <span v-if="localeCountry(locale)" class="fi rounded" :class="`fi-${localeCountry(locale)}`" aria-hidden="true"></span>
              <Icon v-else icon="lucide:globe" class="size-3.5" aria-hidden="true" />
              {{ localeName(locale) }}
            </Button>
          </div>
          <ol v-if="progress && steps.length > 1" class="flex gap-1.5" :aria-label="t('setup.progress')">
            <li v-for="(step, i) in steps" :key="step.id" class="flex-1" :aria-current="i === index ? 'step' : undefined">
              <span class="block h-1 rounded-full transition-colors" :class="i <= index ? 'bg-flixer-accent' : 'bg-flixer-border'"></span>
            </li>
          </ol>
        </header>

        <div v-if="needCode" class="flex flex-1 items-center justify-center px-6 py-8">
          <RecoveryCodePrompt :message="codeMessage" :title="keyRequested ? t('setup.key.title') : undefined" :description="keyRequested ? t('setup.key.description') : undefined" :hint="keyRequested ? t('setup.key.hint') : undefined" @submit="submitCode" />
        </div>

        <div v-else-if="loadError" class="flex flex-col items-center gap-5 px-8 pt-6 pb-12 text-center" role="alert">
          <div class="flex max-w-sm flex-col gap-2">
            <h2 class="text-xl font-semibold">{{ loadError === 'locked' ? t('setup.lockedTitle') : t('setup.loadFailedTitle') }}</h2>
            <p class="text-sm leading-6 text-flixer-muted">{{ loadError === 'locked' ? t('setup.locked') : t('setup.loadFailed') }}</p>
          </div>
          <div class="flex flex-wrap justify-center gap-3">
            <Button v-if="loadError === 'locked'" type="button" class="h-11 rounded-lg border-0 bg-flixer-primary px-6 text-sm font-semibold text-white transition hover:bg-flixer-primary hover:brightness-110" @click="void router.push({ name: 'login' })">{{ t('setup.signIn') }}</Button>
            <Button v-if="loadError === 'locked'" type="button" class="h-11 rounded-lg border border-flixer-border bg-transparent px-6 text-sm font-semibold text-flixer-text transition hover:bg-white/5" @click="useRecoveryKey">{{ t('setup.key.use') }}</Button>
            <Button type="button" class="h-11 rounded-lg border border-flixer-border bg-transparent px-6 text-sm font-semibold text-flixer-text transition hover:bg-white/5" @click="void load()">{{ t('setup.retry') }}</Button>
          </div>
        </div>

        <div v-else-if="!progress" class="flex flex-1 items-center justify-center gap-2.5 text-sm text-flixer-muted" role="status">
          <Icon icon="lucide:loader-2" class="size-4 animate-spin text-flixer-accent" aria-hidden="true" />
          {{ t('setup.loading') }}
        </div>

        <template v-else>
          <div class="relative min-h-0 flex-1 overflow-hidden">
            <div class="flex h-full transition-transform duration-500 ease-out motion-reduce:transition-none" :style="{ transform: `translateX(-${index * 100}%)` }">
              <section
                v-for="(step, i) in steps"
                :key="step.id"
                :ref="
                  (el) => {
                    if (el) panes[i] = el as HTMLElement
                  }
                "
                class="h-full w-full shrink-0 overflow-y-auto px-6 py-8 sm:px-10"
                :inert="i !== index"
                :aria-hidden="i !== index"
                :aria-label="t(step.titleKey)"
              >
                <div class="mx-auto w-full max-w-2xl">
                  <component :is="components[i]" v-if="i <= reached" :ref="(el: Element | ComponentPublicInstance | null) => setHandle(i, el)" />
                </div>
              </section>
            </div>
          </div>

          <footer class="flex shrink-0 items-center justify-between gap-3 border-t border-flixer-border/60 bg-flixer-background/40 px-6 py-4 sm:px-10">
            <Button type="button" class="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border-0 bg-transparent px-4 text-sm font-semibold text-flixer-muted transition hover:bg-white/5 hover:text-flixer-text disabled:invisible" :disabled="index === 0 || submitting" @click="back">
              <Icon icon="lucide:arrow-left" class="size-4 shrink-0" aria-hidden="true" />
              <span>{{ t('setup.back') }}</span>
            </Button>

            <div class="flex items-center gap-2.5">
              <Button
                v-if="currentStep?.optional && !isLast"
                type="button"
                class="inline-flex h-10 items-center justify-center rounded-lg border border-flixer-border/80 bg-transparent px-4 text-sm font-semibold text-flixer-muted transition hover:border-flixer-border hover:bg-white/5 hover:text-flixer-text disabled:opacity-50"
                :disabled="submitting"
                @click="void skip()"
              >
                {{ t('setup.skipForNow') }}
              </Button>

              <Button
                type="button"
                class="inline-flex h-10 min-w-32 items-center justify-center gap-1.5 rounded-lg border-0 bg-flixer-primary px-6 text-sm font-semibold text-white shadow-md shadow-flixer-primary/25 transition hover:bg-flixer-primary hover:brightness-110 disabled:opacity-60"
                :disabled="submitting || !canContinue"
                @click="void advance()"
              >
                <span>{{ submitting ? t('setup.working') : isLast ? t('setup.finish') : t('setup.continue') }}</span>
                <Icon v-if="!submitting" :icon="isLast ? 'lucide:rocket' : 'lucide:arrow-right'" class="size-4 shrink-0" aria-hidden="true" />
              </Button>
            </div>
          </footer>
        </template>
      </div>
    </div>
  </main>
</template>
