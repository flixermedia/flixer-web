<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ApiKeyScopeDefinition, ApiKeyScopePreset } from '../../api/admin'
import UiButton from '../ui/UiButton.vue'
import UiCheckbox from '../ui/UiCheckbox.vue'

const props = defineProps<{
  modelValue: string[]
  scopes: ApiKeyScopeDefinition[]
  presets: ApiKeyScopePreset[]
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
}>()

const { t } = useI18n()

const isFullAccess = computed(() => props.modelValue.includes('*'))

const groupedScopes = computed(() => {
  const groups = new Map<string, ApiKeyScopeDefinition[]>()
  for (const scope of props.scopes) {
    if (scope.id === '*') continue
    const list = groups.get(scope.group) ?? []
    list.push(scope)
    groups.set(scope.group, list)
  }
  return [...groups.entries()].map(([group, items]) => ({ group, items }))
})

function applyPreset(preset: ApiKeyScopePreset) {
  emit('update:modelValue', [...preset.scopes])
}

function toggleFullAccess(checked: boolean) {
  if (checked) {
    emit('update:modelValue', ['*'])
  } else {
    emit('update:modelValue', [])
  }
}

function toggleScope(id: string, checked: boolean) {
  const next = new Set(props.modelValue.filter((scope) => scope !== '*'))
  if (checked) next.add(id)
  else next.delete(id)
  emit('update:modelValue', [...next])
}

function setGroup(items: ApiKeyScopeDefinition[], selectAll: boolean) {
  const next = new Set(props.modelValue.filter((scope) => scope !== '*'))
  for (const item of items) {
    if (selectAll) next.add(item.id)
    else next.delete(item.id)
  }
  emit('update:modelValue', [...next])
}

function presetActive(preset: ApiKeyScopePreset): boolean {
  if (preset.scopes.length !== props.modelValue.length) return false
  return preset.scopes.every((scope) => props.modelValue.includes(scope))
}
</script>

<template>
  <div class="space-y-4">
    <div>
      <p class="mb-2 text-xs font-medium text-flixer-muted">{{ t('admin.devices.presets') }}</p>
      <div class="flex flex-wrap gap-1.5">
        <UiButton
          v-for="preset in props.presets"
          :key="preset.id"
          type="button"
          :variant="presetActive(preset) ? 'primary' : 'secondary'"
          size="xs"
          :disabled="props.disabled"
          :title="preset.description"
          @click="applyPreset(preset)"
        >
          {{ preset.label }}
        </UiButton>
      </div>
    </div>

    <div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
      <UiCheckbox
        :model-value="isFullAccess"
        :disabled="props.disabled"
        :label="t('admin.devices.fullAccess')"
        @update:model-value="toggleFullAccess"
      />
      <p class="mt-1 pl-6 text-xs text-flixer-muted">{{ t('admin.devices.permissionsHint') }}</p>
    </div>

    <div v-if="!isFullAccess" class="space-y-3">
      <div
        v-for="{ group, items } in groupedScopes"
        :key="group"
        class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5"
      >
        <div class="mb-2.5 flex items-center justify-between gap-2">
          <p class="text-[11px] font-semibold uppercase tracking-wider text-flixer-muted">
            {{ t(`admin.devices.groups.${group}`, group) }}
          </p>
          <div class="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              class="text-flixer-accent hover:underline disabled:opacity-50"
              :disabled="props.disabled"
              @click="setGroup(items, true)"
            >
              {{ t('admin.devices.selectAll') }}
            </button>
            <span class="text-flixer-border">·</span>
            <button
              type="button"
              class="text-flixer-muted hover:text-flixer-text hover:underline disabled:opacity-50"
              :disabled="props.disabled"
              @click="setGroup(items, false)"
            >
              {{ t('admin.devices.clear') }}
            </button>
          </div>
        </div>
        <div class="grid gap-2 sm:grid-cols-2">
          <div v-for="scope in items" :key="scope.id" class="rounded-lg border border-flixer-border/40 bg-flixer-surface/30 px-2.5 py-2">
            <UiCheckbox
              :model-value="props.modelValue.includes(scope.id)"
              :disabled="props.disabled"
              :label="scope.label"
              @update:model-value="toggleScope(scope.id, $event)"
            />
            <p class="mt-0.5 pl-6 text-[11px] leading-4 text-flixer-muted">{{ scope.description }}</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
