<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button'
import { computed, ref, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import AuthImage from '../ui/AuthImage.vue'
import BlurImage from '../ui/BlurImage.vue'
import type { ExternalRequestStatus } from '../../api'
import { requestStatusLabelKey } from '../../composables/requestStatus'
import { useAccess } from '../../composables/useAccess'
import { useCardTrailerPreview } from '../../composables/useCardTrailerPreview'
import { lockOf, requestLock } from '../../composables/usePayments'
import { badgeToneClasses } from '../plugins/classes'
import type { BadgeTone } from '../../plugins/viewTypes'
import { isTvMode } from '../../platform/tvMode'

const props = withDefaults(
  defineProps<{
    title: string
    itemId?: string
    /** Index of the image to show, or null/undefined when the item has none yet. */
    imageIndex?: number | null
    version?: string
    blurhash?: string | null
    subtitle?: string
    variant?: 'poster' | 'landscape' | 'library' | 'square'
    progress?: number
    /** Overrides the default link to the item's page. */
    to?: RouteLocationRaw
    /** Shows a corner button that marks the item as watched. */
    markable?: boolean
    dismissible?: boolean
    dismissLabel?: string
    posterUrl?: string | null
    requestStatus?: ExternalRequestStatus
    /** A small corner label, e.g. a plugin-provided status. */
    badge?: { text: string; tone: BadgeTone }
    /** The item is blocked by the viewer's limits and can only be opened after a PIN unlock. */
    locked?: boolean
  }>(),
  { variant: 'poster' },
)

const emit = defineEmits<{ watched: []; dismiss: [] }>()
const { t } = useI18n()
const { requestUnlock, canUnlock } = useAccess()

const paywalled = computed(() => lockOf(props.itemId)?.locked === true)
watchEffect(() => {
  if (props.itemId && props.variant !== 'library') requestLock(props.itemId)
})

const {
  trailer,
  previewActive,
  previewReady,
  previewMuted,
  streamFailed,
  onPointerEnter,
  onPointerLeave,
  onStreamError,
  toggleMuted,
  ensurePlayback,
} = useCardTrailerPreview(
  () => !isTvMode.value && !props.posterUrl && !props.locked && (props.variant === 'poster' || props.variant === 'landscape'),
  () => props.itemId,
)

const previewVideoRef = ref<HTMLVideoElement | null>(null)
watch(previewVideoRef, (video) => {
  if (video) void ensurePlayback(video)
})

const linkTo = computed(() => (props.locked ? null : props.to) ?? (props.variant !== 'library' && props.itemId ? { name: 'media-item', params: { id: props.itemId } } : null))
const statusClass = computed(
  () =>
    ({
      pending: 'border-amber-300/30 bg-amber-300/15 text-amber-100',
      approved: 'border-flixer-accent/30 bg-flixer-accent/15 text-white',
      available: 'border-emerald-300/30 bg-emerald-300/15 text-emerald-100',
      declined: 'border-red-300/30 bg-red-300/15 text-red-100',
      failed: 'border-red-300/30 bg-red-300/15 text-red-100',
      none: '',
    })[props.requestStatus ?? 'none'],
)
</script>

<template>
  <li class="group/card relative shrink-0 snap-start" :class="{
    'w-36 sm:w-44': variant === 'poster' || variant === 'square',
    'w-64 sm:w-72': variant === 'landscape',
    'w-56 sm:w-64': variant === 'library',
  }" @pointerenter="onPointerEnter" @mouseleave="onPointerLeave">
    <component :is="linkTo ? RouterLink : 'a'" v-bind="linkTo ? { to: linkTo } : { href: '#' }"
      :aria-label="locked ? t('access.restrictedTitle', { title }) : undefined"
      @click="locked && ($event.preventDefault(), canUnlock && requestUnlock())"
      class="group block rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flixer-accent">
      <div
        class="relative overflow-hidden rounded border border-flixer-border bg-flixer-surface transition duration-300 group-hover:-translate-y-1 group-hover:border-white/30 group-hover:shadow-xl group-hover:shadow-black/50"
        :class="variant === 'poster' ? 'aspect-[2/3]' : variant === 'square' ? 'aspect-square' : 'aspect-video'">
        <BlurImage v-if="posterUrl" :src="posterUrl" :blurhash="blurhash" alt="" loading="lazy"
          referrerpolicy="no-referrer"
          img-class="size-full object-cover transition duration-500 group-hover:scale-105" />
        <AuthImage v-else-if="itemId && imageIndex !== null && imageIndex !== undefined" scope="library"
          :item-id="itemId" :index="imageIndex" :version="version" :blurhash="blurhash"
          :width="variant === 'landscape' ? 300 : variant === 'library' ? 260 : 200"
          :alt="variant === 'library' ? '' : title"
          img-class="size-full object-cover transition duration-500 group-hover:scale-105" />
        <span v-else-if="variant !== 'library'"
          class="absolute inset-0 grid place-items-center p-3 text-center text-sm font-medium text-flixer-muted">{{
            title }}</span>

        <template v-if="variant === 'library'">
          <div class="theme-dark absolute inset-0">
            <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"></div>
            <span class="absolute inset-x-4 bottom-3 text-lg font-semibold text-white">{{ title }}</span>
          </div>
        </template>

        <template v-else>
          <div v-if="previewActive && trailer?.streamUrl && !streamFailed"
            class="theme-dark absolute inset-0 z-10 overflow-hidden bg-black transition-opacity duration-300"
            :class="previewReady ? 'opacity-100' : 'opacity-0'">
            <video ref="previewVideoRef" :src="trailer.streamUrl" class="size-full object-cover" autoplay
              :muted="previewMuted" playsinline loop @playing="previewReady = true" @error="onStreamError" />
          </div>
          <div class="theme-dark absolute inset-0 grid transition" :class="[
            posterUrl ? 'items-end justify-end bg-gradient-to-t from-black/30 via-transparent to-transparent p-2' : 'place-items-center bg-black/40 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
            previewActive && previewReady ? '!opacity-0 pointer-events-none' : '',
          ]">
              <span
                class="grid place-items-center rounded-full border border-white/25 bg-black/65 text-white shadow-lg backdrop-blur transition group-hover:scale-105"
                :class="posterUrl ? 'size-9 sm:size-10' : 'size-12'">
                <Icon v-if="posterUrl" icon="lucide:plus" class="size-6" aria-hidden="true" />
                <Icon v-else icon="lucide:play" class="ml-0.5 size-5" aria-hidden="true" />
              </span>
            </div>
            <div v-if="locked" class="theme-dark absolute inset-0 grid place-items-center bg-black/65 backdrop-blur-md">
              <span class="flex flex-col items-center gap-2 text-white">
                <Icon icon="lucide:lock" class="size-8" aria-hidden="true" /><span
                  class="rounded-full border border-white/25 bg-black/50 px-2.5 py-1 text-[10px] font-bold">{{
                    t('access.restrictedBadge') }}</span>
              </span>
            </div>
            <span v-if="paywalled && !locked"
              class="absolute right-2 top-2 grid size-7 place-items-center rounded-full border border-white/25 bg-black/60 text-white shadow-sm backdrop-blur-md"
              :title="t('payments.lock.badge')" role="img" :aria-label="t('payments.lock.badge')">
              <Icon icon="lucide:lock" class="size-3.5" aria-hidden="true" />
            </span>
            <span v-if="requestStatus && requestStatus !== 'none'"
              class="absolute left-2 top-2 rounded-full border px-2.5 py-1 text-[10px] font-bold shadow-sm backdrop-blur-md"
              :class="statusClass" :aria-label="t(requestStatusLabelKey(requestStatus))">{{
                t(requestStatusLabelKey(requestStatus)) }}</span>
            <span v-if="badge && (!requestStatus || requestStatus === 'none')"
              class="absolute left-2 top-2 rounded-full border px-2.5 py-1 text-[10px] font-bold shadow-sm backdrop-blur-md"
              :class="badgeToneClasses[badge.tone]">{{ badge.text }}</span>
            <div v-if="progress !== undefined" class="absolute inset-x-0 bottom-0 h-1 bg-white/25">
              <div class="h-full bg-flixer-accent" :style="{ width: `${progress}%` }"></div>
            </div>
        </template>
      </div>

      <div v-if="variant !== 'library'" class="mt-2 px-0.5">
        <p class="truncate text-sm font-medium text-flixer-text">{{ title }}</p>
        <p v-if="subtitle" class="truncate text-xs text-flixer-muted">{{ subtitle }}</p>
      </div>
    </component>
    <Button v-if="previewActive && previewReady && trailer?.streamUrl && !streamFailed && !isTvMode" type="button"
      class="theme-dark absolute top-2 z-20 grid size-8 place-items-center rounded border-0 bg-black/70 p-0 text-white opacity-0 transition hover:bg-black/90 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent group-hover/card:opacity-100"
      :class="markable || dismissible ? 'right-11' : 'right-2'"
      :aria-label="previewMuted ? 'Unmute trailer' : 'Mute trailer'"
      :title="previewMuted ? 'Unmute trailer' : 'Mute trailer'" @click.stop="toggleMuted">
      <Icon :icon="previewMuted ? 'lucide:volume-x' : 'lucide:volume-2'" class="size-4" aria-hidden="true" />
    </Button>
    <Button v-if="markable && !isTvMode" type="button"
      class="theme-dark absolute right-2 top-2 grid size-8 place-items-center rounded border-0 bg-black/70 p-0 text-white opacity-0 transition hover:bg-black/90 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent group-hover/card:opacity-100 [@media(hover:none)]:opacity-100"
      :aria-label="t('mediaItem.markWatched')" :title="t('mediaItem.markWatched')" @click.stop="emit('watched')">
      <Icon icon="lucide:check" class="size-4" aria-hidden="true" />
    </Button>
    <Button v-if="dismissible && !isTvMode" type="button"
      class="theme-dark absolute right-2 top-2 grid size-8 place-items-center rounded border-0 bg-black/70 p-0 text-white opacity-0 transition hover:bg-black/90 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent group-hover/card:opacity-100 [@media(hover:none)]:opacity-100"
      :aria-label="dismissLabel ?? t('recommendationFeedback.dismiss')"
      :title="dismissLabel ?? t('recommendationFeedback.dismiss')" @click.stop="emit('dismiss')">
      <Icon icon="lucide:x" class="size-4" aria-hidden="true" />
    </Button>
    <slot name="actions" />
  </li>
</template>
