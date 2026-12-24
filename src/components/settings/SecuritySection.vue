<script setup lang="ts">
import { isNativeApp } from '../../platform/serverConnection'
import PasskeysSection from './PasskeysSection.vue'
import PasswordSection from './PasswordSection.vue'
</script>

<template>
  <div class="grid gap-6 xl:grid-cols-2 xl:items-start">
    <div class="rounded-xl border border-flixer-border/70 bg-flixer-surface/45 p-5 sm:p-6">
      <PasswordSection />
    </div>
    <div v-if="!isNativeApp()" class="rounded-xl border border-flixer-border/70 bg-flixer-surface/45 p-5 sm:p-6">
      <PasskeysSection />
    </div>
  </div>
</template>
