<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { adminQuery } from '../adminNav'
import AdminSection from '../AdminSection.vue'

const { t } = useI18n()
const links = [
  { key: 'libraries', icon: 'lucide:folder-heart', query: adminQuery('library', 'libraries') },
  { key: 'tasks', icon: 'lucide:clock', query: adminQuery('library', 'tasks') },
  { key: 'users', icon: 'lucide:users', query: adminQuery('users', 'users') },
  { key: 'requests', icon: 'lucide:inbox', query: adminQuery('requests') },
  { key: 'updates', icon: 'lucide:download', query: adminQuery('settings', 'updates') },
  { key: 'backups', icon: 'lucide:database', query: adminQuery('settings', 'backups') },
] as const
</script>

<template>
  <AdminSection :title="t('admin.dashboard.widgets.shortcuts')" icon="lucide:zap" class="h-full">
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <RouterLink
        v-for="link in links"
        :key="link.key"
        :to="{ path: '/admin', query: link.query }"
        class="flex items-center gap-2.5 rounded-lg border border-flixer-border/70 bg-flixer-background/40 px-3.5 py-2.5 text-xs font-semibold text-flixer-text transition hover:border-flixer-accent/50 hover:bg-flixer-primary/15 focus-visible:outline-2 focus-visible:outline-flixer-accent"
      >
        <Icon :icon="link.icon" class="size-4 shrink-0 text-flixer-accent" aria-hidden="true" />
        <span class="truncate">{{ t(`admin.dashboard.shortcutNames.${link.key}`) }}</span>
      </RouterLink>
    </div>
  </AdminSection>
</template>
