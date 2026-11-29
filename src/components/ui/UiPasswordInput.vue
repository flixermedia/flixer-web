<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/vue/field'
import { PasswordInput, PasswordInputControl, PasswordInputToggle } from '@ui-sdk/vue/password-input'
import { ref } from 'vue'

defineOptions({ inheritAttrs: false })

withDefaults(
  defineProps<{
    label?: string
    hint?: string
    disabled?: boolean
    required?: boolean
    autoComplete?: 'current-password' | 'new-password' | 'off'
    ariaLabel?: string
  }>(),
  {
    disabled: false,
    required: false,
  },
)

const model = defineModel<string>({ default: '' })
const visible = ref(false)
</script>

<template>
  <Field class="flex min-w-0 flex-col gap-2" :class="$attrs.class">
    <FieldLabel v-if="label" class="text-xs font-semibold text-flixer-muted">{{ label }}</FieldLabel>
    <PasswordInput
      v-model="model"
      v-model:visible="visible"
      :disabled="disabled"
      :required="required"
      :auto-complete="autoComplete"
      class="flex h-11 w-full min-w-0 items-center overflow-hidden rounded border border-flixer-border bg-flixer-surface/50 outline-none focus-within:border-flixer-accent/60"
    >
      <PasswordInputControl
        v-bind="{ ...$attrs, class: undefined }"
        :aria-label="ariaLabel || label"
        class="h-full min-w-0 flex-1 border-0 bg-transparent px-3.5 text-sm text-flixer-text outline-none placeholder:text-flixer-muted/70 disabled:opacity-60"
      />
      <PasswordInputToggle
        :aria-label="visible ? 'Hide password' : 'Show password'"
        class="grid h-full w-10 shrink-0 place-items-center text-flixer-muted transition hover:text-white"
      >
        <Icon :icon="visible ? 'lucide:eye-off' : 'lucide:eye'" class="size-4" aria-hidden="true" />
      </PasswordInputToggle>
    </PasswordInput>
    <FieldDescription v-if="hint" class="text-xs text-flixer-muted">{{ hint }}</FieldDescription>
  </Field>
</template>
