<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink, useRouter } from "vue-router";
import { AUDIO_BITRATES, ORIGINAL_AUDIO_QUALITY, useAudioPlayer } from "../../composables/useAudioPlayer";
import { useRadioPlayerStore } from "../../stores/radioPlayer";
import { notify } from "../../composables/notify";
import { useParty } from "../../composables/useParty";
import AuthImage from "../ui/AuthImage.vue";
import AudioEqualizerModal from "./AudioEqualizerModal.vue";
import { openModal } from "@kolirt/vue-modal";
import AddToPlaylistModal from "../AddToPlaylistModal.vue";
const MusicQueueDrawer = defineAsyncComponent(() => import("./MusicQueueDrawer.vue"));
import { formatTime } from "./formatTime";
import { catchError } from "../../utils/catchError";
import { copyToClipboard } from "../../utils/clipboard";
import { Button } from "@ui-sdk/vue/button";
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from "@ui-sdk/vue/slider";
import { isTvMode } from "../../platform/tvMode";
import { useLiquidGlass } from "../../composables/useLiquidGlass";
import UiButton from "../ui/UiButton.vue";

const { t } = useI18n();
const router = useRouter();
const player = useAudioPlayer();
const radio = useRadioPlayerStore();
const party = useParty();
const partyBusy = ref(false);
const queueOpen = ref(false);
const moreOpen = ref(false);
const moreRoot = ref<HTMLElement | null>(null);
const karaokeOpen = ref(false);
const karaokeRoot = ref<HTMLElement | null>(null);
const glassSurface = ref<HTMLElement | null>(null);
const { isActive: liquidGlassActive } = useLiquidGlass(glassSurface, {
	material: "regular",
	quality: "medium",
	borderRadius: 12,
});
const lastNonZeroVolume = ref(1);

const hostingListen = computed(() => party.isHost.value && party.party.value?.kind === "music");
const canParty = computed(() => !party.party.value || hostingListen.value);
const { current, isPlaying, isLoading, currentTime, duration, volume, shuffle, repeat, lyricsOpen } = player;

const radioActive = computed(() => radio.isPlaying || radio.isConnecting);
const visible = computed(() => (current.value !== null || radioActive.value) && !lyricsOpen.value);
const progress = computed(() => (duration.value > 0 ? (currentTime.value / duration.value) * 100 : 0));
const radioDuration = computed(() => radio.nowPlaying.track?.durationSeconds ?? 0);
const radioProgress = computed(() =>
	radioDuration.value > 0 ? Math.min(100, (radio.elapsedSeconds / radioDuration.value) * 100) : 0,
);

watch(current, (track) => {
	if (track && radioActive.value) {
		radio.stop();
	}
});

watch(visible, (value) => document.documentElement.classList.toggle("has-mini-player", value), { immediate: true });

async function onParty() {
	if (partyBusy.value || !current.value) return;
	partyBusy.value = true;
	moreOpen.value = false;
	try {
		if (hostingListen.value) {
			const ok = await copyToClipboard(party.inviteLink());
			if (!ok) {
				notify.error(t("party.copyFailed"));
				return;
			}
			notify.success(t("party.linkCopied"));
		} else {
			const [error, started] = await catchError(party.start(current.value.id));
			if (error) {
				notify.error(t("party.startFailed"));
				return;
			}
			if (!started) return;
		}
	} finally {
		partyBusy.value = false;
	}
}

function addCurrentToPlaylist() {
	moreOpen.value = false;
	if (current.value) void openModal(AddToPlaylistModal, { props: { itemId: current.value.id, title: current.value.title } }).catch(() => undefined);
}

function openEqualizer() {
	moreOpen.value = false;
	void openModal(AudioEqualizerModal, { group: "default" }).catch(() => undefined);
}

function selectSleepTimer(target: number | "end_of_track" | null) {
	player.setSleepTimer(target);
	moreOpen.value = false;
}

function toggleMute() {
	if (volume.value > 0) {
		lastNonZeroVolume.value = volume.value;
		player.setVolume(0);
	} else {
		player.setVolume(lastNonZeroVolume.value || 1);
	}
}

function onDocClick(event: MouseEvent) {
	if (moreOpen.value && moreRoot.value && !moreRoot.value.contains(event.target as Node)) {
		moreOpen.value = false;
	}
	if (karaokeOpen.value && karaokeRoot.value && !karaokeRoot.value.contains(event.target as Node)) {
		karaokeOpen.value = false;
	}
}

function onKeydown(event: KeyboardEvent) {
	if (event.key === "Escape") {
		moreOpen.value = false;
		karaokeOpen.value = false;
	}
}

function onKaraokeButtonClick() {
	if (!player.karaokeEnabled.value) {
		player.toggleKaraoke();
		karaokeOpen.value = true;
		return;
	}
	karaokeOpen.value = !karaokeOpen.value;
}

function turnOffKaraoke() {
	karaokeOpen.value = false;
	if (player.karaokeEnabled.value) player.toggleKaraoke();
}

onMounted(() => {
	document.addEventListener("click", onDocClick);
	window.addEventListener("keydown", onKeydown);
});
onBeforeUnmount(() => {
	document.removeEventListener("click", onDocClick);
	window.removeEventListener("keydown", onKeydown);
});
</script>

<template>
	<div
		v-if="visible && (radioActive || current)"
		data-haptic
		class="tv-mini-player fixed inset-x-0 bottom-[calc(var(--tabbar-height,0px)+0.5rem)] z-40 px-3 lg:bottom-3 lg:px-6"
		role="region"
		:aria-label="t('music.player')"
	>
		<div
			class="relative mx-auto max-w-6xl overflow-visible rounded-xl border shadow-[0_16px_48px_rgba(0,0,0,0.65)]"
			:class="liquidGlassActive ? 'border-transparent bg-flixer-surface/35 backdrop-blur-none' : 'border-white/12 bg-flixer-surface/85 backdrop-blur-2xl'"
		>
			<div v-if="liquidGlassActive" ref="glassSurface" class="pointer-events-none absolute inset-0 z-0 rounded-[inherit]" aria-hidden="true"></div>
			<div class="relative z-10 h-0.5 overflow-hidden rounded-t-xl bg-white/10 sm:hidden" aria-hidden="true">
				<div
					class="h-full bg-flixer-accent transition-[width] duration-150"
					:style="{ width: `${radioActive ? radioProgress : progress}%` }"
				></div>
			</div>

			<!-- Radio Station Live Player Mode -->
			<div
				v-if="radioActive"
				class="relative z-10 flex items-center justify-between gap-2 px-3 py-2 sm:gap-4 sm:px-4 sm:py-2.5 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-6"
			>
				<!-- Left: Track Album Art / Station Poster & Info -->
				<div class="flex min-w-0 flex-1 items-center gap-3">
					<Button
						type="button"
						class="size-10 shrink-0 overflow-hidden rounded-lg border-0 bg-flixer-background p-0 ring-1 ring-white/10 transition hover:bg-flixer-background hover:ring-white/25 md:size-11"
						:aria-label="t('music.lyrics')"
						@click="router.push({ name: 'lyrics' })"
					>
						<AuthImage
							v-if="radio.nowPlaying.track?.hasCover"
							scope="library"
							:item-id="radio.nowPlaying.track.id"
							:index="0"
							:width="96"
							alt=""
						/>
						<img
							v-else-if="radio.activeStation"
							:src="radio.activeStation.posterUrl"
							:alt="radio.activeStation.name"
							class="size-full object-cover"
						/>
					</Button>
					<div class="min-w-0">
						<div class="flex items-center gap-2">
							<p class="truncate text-sm font-semibold text-white">
								{{ radio.nowPlaying.track?.title ?? radio.nowPlaying.stationName }}
							</p>
							<span class="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
								<span class="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
								LIVE
							</span>
						</div>
						<p v-if="radio.nowPlaying.djSpeaking" class="truncate text-xs text-flixer-accent">
							DJ On Air{{ radio.nowPlaying.djTranscript ? `: ${radio.nowPlaying.djTranscript}` : "" }}
						</p>
						<p v-else class="truncate text-xs text-flixer-muted">
							{{ radio.nowPlaying.track?.artist ?? radio.nowPlaying.stationTagline }}
							<span v-if="radio.nowPlaying.stationName" class="text-white/40">
								· {{ radio.nowPlaying.stationName }}
							</span>
						</p>
					</div>
				</div>

				<!-- Center: Live Controls & Elapsed -->
				<div class="flex flex-col items-center gap-1.5">
					<div class="flex items-center gap-2">
						<Button
							type="button"
							class="grid size-9 place-items-center rounded-full border-0 bg-white p-0 text-flixer-background shadow-md transition hover:scale-105 hover:bg-white/90 active:scale-95"
							:aria-label="radio.isPlaying ? t('music.pause') : t('music.play')"
							@click="radio.stop()"
						>
							<span
								v-if="radio.isConnecting"
								class="size-4 animate-spin rounded-full border-2 border-flixer-background/30 border-t-flixer-background"
								aria-hidden="true"
							></span>
							<Icon v-else icon="lucide:pause" class="size-4" aria-hidden="true" />
						</Button>
					</div>

					<div
						v-if="radioDuration > 0"
						class="hidden w-[22rem] max-w-[36vw] items-center gap-2 text-[11px] text-flixer-muted sm:flex"
					>
						<span class="w-9 text-right tabular-nums">{{ formatTime(radio.elapsedSeconds) }}</span>
						<div class="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
							<div
								class="h-full rounded-full bg-emerald-400 transition-[width] duration-300"
								:style="{ width: `${radioProgress}%` }"
							></div>
						</div>
						<span class="w-9 tabular-nums">{{ formatTime(radioDuration) }}</span>
					</div>
				</div>

				<!-- Right: Lyrics, Volume, Close -->
				<div class="flex items-center justify-end gap-1">
					<UiButton
						v-if="!current?.isAudiobook"
						variant="ghost"
						size="icon-sm"
						pill
						icon="lucide:mic-2"
						class="text-white/75"
						:aria-label="t('music.lyrics')"
						:title="t('music.lyrics')"
						@click="router.push({ name: 'lyrics' })"
					/>

					<div class="hidden items-center gap-1.5 pl-1 lg:flex">
						<UiButton
							variant="ghost"
							size="icon-sm"
							pill
							:icon="radio.muted || radio.volume === 0 ? 'lucide:volume-x' : radio.volume < 0.5 ? 'lucide:volume-1' : 'lucide:volume-2'"
							class="text-white/75"
							:aria-label="t('music.volume')"
							@click="radio.toggleMute()"
						/>
						<Slider
							:min="0"
							:max="1"
							:step="0.01"
							:value="radio.muted ? 0 : radio.volume"
							class="group w-20 min-w-0"
							@value-change="value => typeof value === 'number' && radio.setVolume(value)"
						>
							<SliderControl class="h-3 cursor-pointer">
								<SliderTrack class="h-1 rounded-full bg-white/15">
									<SliderIndicator class="rounded-full bg-white group-hover:bg-flixer-accent" />
									<SliderThumb :aria-label="t('music.volume')" class="size-3 rounded-full border-0 bg-white opacity-0 transition-opacity group-hover:opacity-100" />
								</SliderTrack>
							</SliderControl>
						</Slider>
					</div>

					<UiButton
						v-if="!current?.isAudiobook"
						variant="ghost"
						size="icon-sm"
						pill
						icon="lucide:x"
						:aria-label="t('music.close')"
						@click="radio.stop()"
					/>
				</div>
			</div>

			<!-- Personal Music Queue Player Mode -->
			<div v-else-if="current" class="relative z-10 flex items-center justify-between gap-2 px-3 py-2 sm:gap-4 sm:px-4 sm:py-2.5 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-6">
				<!-- Left: Track Info -->
				<div class="flex min-w-0 flex-1 items-center gap-3">
					<Button
						type="button"
						class="size-10 shrink-0 overflow-hidden rounded-lg border-0 bg-flixer-background p-0 ring-1 ring-white/10 transition hover:bg-flixer-background hover:ring-white/25 md:size-11"
						:aria-label="t('music.lyrics')"
						@click="router.push({ name: 'lyrics' })"
					>
						<AuthImage
							v-if="current.art"
							scope="library"
							:item-id="current.art.itemId"
							:index="current.art.index"
							:version="current.art.version"
							:width="96"
							alt=""
						/>
					</Button>
					<div class="min-w-0">
						<RouterLink
							v-if="current.albumId"
							:to="{ name: 'media-item', params: { id: current.albumId } }"
							class="block truncate text-sm font-semibold text-white hover:underline"
						>
							{{ current.title }}
						</RouterLink>
						<p v-else class="truncate text-sm font-semibold text-white">{{ current.title }}</p>
						<RouterLink
							v-if="current.artist && current.artistId && !player.error.value"
							:to="{ name: 'person', params: { id: current.artistId } }"
							class="block truncate text-xs text-flixer-muted hover:text-white hover:underline"
						>
							{{ current.artist }}
						</RouterLink>
						<p v-else class="truncate text-xs text-flixer-muted">
							{{ player.error.value ? t("music.error") : (current.artist ?? current.album ?? "") }}
						</p>
					</div>
				</div>

				<!-- Center: Transport & Seek -->
				<div class="flex flex-col items-center gap-1.5">
					<div class="flex items-center gap-1 sm:gap-2">
						<UiButton
							variant="ghost"
							size="icon-sm"
							pill
							icon="lucide:shuffle"
							class="hidden sm:grid"
							:class="shuffle ? 'text-flixer-accent' : 'text-white/60 hover:text-white'"
							:aria-pressed="shuffle"
							:aria-label="t('music.shuffle')"
							@click="player.toggleShuffle()"
						/>
						<UiButton
							variant="ghost"
							size="icon-sm"
							pill
							icon="lucide:skip-back"
							class="text-white/85"
							:aria-label="t('music.previous')"
							@click="player.previous()"
						/>
						<Button
							type="button"
							class="grid size-9 place-items-center rounded-full border-0 bg-white p-0 text-flixer-background shadow-md transition hover:scale-105 hover:bg-white/90 active:scale-95"
							:aria-label="isPlaying ? t('music.pause') : t('music.play')"
							@click="player.toggle()"
						>
							<span
								v-if="isLoading"
								class="size-4 animate-spin rounded-full border-2 border-flixer-background/30 border-t-flixer-background"
								aria-hidden="true"
							></span>
							<Icon v-else-if="isPlaying" icon="lucide:pause" class="size-4" aria-hidden="true" />
							<Icon v-else icon="lucide:play" class="size-4 translate-x-px" aria-hidden="true" />
						</Button>
						<UiButton
							variant="ghost"
							size="icon-sm"
							pill
							icon="lucide:skip-forward"
							class="text-white/85 disabled:opacity-35"
							:disabled="!player.hasNext.value"
							:aria-label="t('music.next')"
							@click="player.next()"
						/>
						<UiButton
							variant="ghost"
							size="icon-sm"
							pill
							:icon="repeat === 'one' ? 'lucide:repeat-1' : 'lucide:repeat'"
							class="hidden sm:grid"
							:class="repeat === 'off' ? 'text-white/60 hover:text-white' : 'text-flixer-accent'"
							:aria-label="repeat === 'one' ? t('music.repeatOne') : repeat === 'all' ? t('music.repeatAll') : t('music.repeat')"
							@click="player.cycleRepeat()"
						/>
					</div>

					<div class="hidden w-[22rem] max-w-[36vw] items-center gap-2 text-[11px] text-flixer-muted sm:flex">
						<span class="w-9 text-right tabular-nums">{{ formatTime(currentTime) }}</span>
						<Slider
							:min="0"
							:max="100"
							:step="0.1"
							:value="progress"
							class="group flex-1"
							@value-change="value => typeof value === 'number' && player.seek((value / 100) * duration)"
						>
							<SliderControl class="h-3 cursor-pointer">
								<SliderTrack class="h-1 rounded-full bg-white/15 transition-all group-hover:h-1.5">
									<SliderIndicator class="rounded-full bg-flixer-accent" />
									<SliderThumb :aria-label="t('music.seek')" class="size-3 rounded-full border-0 bg-white opacity-0 shadow transition-opacity group-hover:opacity-100" />
								</SliderTrack>
							</SliderControl>
						</Slider>
						<span class="w-9 tabular-nums">{{ formatTime(duration) }}</span>
					</div>
				</div>

				<!-- Right: Essential Controls + Overflow Menu -->
				<div class="flex items-center justify-end gap-1">
					<div v-if="!radioActive && !current?.isAudiobook" ref="karaokeRoot" class="relative">
						<UiButton
							variant="ghost"
							size="icon-sm"
							pill
							icon="lucide:mic"
							:class="player.karaokeEnabled.value ? 'bg-white/10 text-flixer-accent' : 'text-white/75'"
							:aria-label="t('music.karaoke')"
							:aria-pressed="player.karaokeEnabled.value"
							:aria-expanded="karaokeOpen"
							:title="t('music.karaoke')"
							@click="onKaraokeButtonClick"
						/>
						<div
							v-if="karaokeOpen && player.karaokeEnabled.value"
							class="absolute bottom-full right-0 z-50 mb-2 w-64 rounded-xl border border-white/12 bg-flixer-surface/95 p-3 shadow-2xl backdrop-blur-xl"
							role="dialog"
							:aria-label="t('music.vocalVolume')"
						>
							<div class="mb-2 flex items-center justify-between gap-2 text-xs">
								<span class="flex items-center gap-1.5 font-medium text-white">
									<Icon icon="lucide:mic" class="size-3.5 text-flixer-accent" aria-hidden="true" />
									{{ t("music.vocalVolume") }}
								</span>
								<div class="flex items-center gap-2">
									<span v-if="player.karaokeState.value === 'preparing'" class="flex items-center gap-1 text-amber-300">
										<span class="size-2.5 animate-spin rounded-full border-2 border-amber-300/30 border-t-amber-300" aria-hidden="true" />
										{{ player.karaokeProgress.value }}%
									</span>
									<span v-else-if="player.karaokeState.value === 'error'" class="text-red-300">
										{{ t("music.karaokeError") }}
									</span>
									<span v-else class="tabular-nums text-flixer-muted">
										{{ Math.round(player.vocalVolume.value * 100) }}%
									</span>
									<UiButton
										variant="ghost"
										size="icon-xs"
										pill
										icon="lucide:power"
										class="text-flixer-muted hover:text-white"
										:aria-label="t('music.karaoke')"
										:title="t('music.karaoke')"
										@click="turnOffKaraoke"
									/>
								</div>
							</div>
							<Slider
								:min="0"
								:max="100"
								:step="1"
								:model-value="Math.round(player.vocalVolume.value * 100)"
								:aria-label="t('music.vocalVolume')"
								@update:model-value="(val) => player.setVocalVolume(val / 100)"
							/>
							<div v-if="player.karaokeState.value === 'preparing'" class="mt-2 space-y-1">
								<div class="h-1.5 w-full overflow-hidden rounded-full bg-white/10" role="progressbar" :aria-valuenow="player.karaokeProgress.value" aria-valuemin="0" aria-valuemax="100">
									<div class="h-full rounded-full bg-amber-400 transition-all duration-300" :style="{ width: `${Math.max(4, player.karaokeProgress.value)}%` }" />
								</div>
								<p class="text-[11px] text-amber-300/90">
									{{ t("music.karaokePreparing", { progress: player.karaokeProgress.value }) }}
								</p>
							</div>
							<p v-else-if="player.karaokeState.value === 'error' && player.karaokeError.value" class="mt-1.5 text-[11px] text-red-300">
								{{ player.karaokeError.value }}
							</p>
						</div>
					</div>

					<UiButton
						v-if="!current?.isAudiobook"
						variant="ghost"
						size="icon-sm"
						pill
						icon="lucide:mic-2"
						class="text-white/75"
						:aria-label="t('music.lyrics')"
						:title="t('music.lyrics')"
						@click="router.push({ name: 'lyrics' })"
					/>

					<UiButton
						v-if="!current?.isAudiobook"
						variant="ghost"
						size="icon-sm"
						pill
						icon="lucide:list-ordered"
						:class="queueOpen ? 'bg-white/10 text-flixer-accent' : 'text-white/75'"
						:aria-label="t('music.queue')"
						:title="t('music.queue')"
						@click="queueOpen = !queueOpen"
					/>

					<div class="hidden items-center gap-1.5 pl-1 lg:flex">
						<UiButton
							variant="ghost"
							size="icon-sm"
							pill
							:icon="volume === 0 ? 'lucide:volume-x' : volume < 0.5 ? 'lucide:volume-1' : 'lucide:volume-2'"
							class="text-white/75"
							:aria-label="t('music.volume')"
							@click="toggleMute"
						/>
						<input
							v-if="isTvMode"
							type="range"
							min="0"
							max="1"
							step="0.01"
							class="h-1 w-20 cursor-pointer accent-flixer-accent"
							:aria-label="t('music.volume')"
							:value="volume"
							@input="(e) => player.setVolume(Number((e.target as HTMLInputElement).value))"
						/>
						<Slider
							v-else
							:min="0"
							:max="1"
							:step="0.01"
							:value="volume"
							class="group w-20 min-w-0"
							@value-change="value => typeof value === 'number' && player.setVolume(value)"
						>
							<SliderControl class="h-3 cursor-pointer">
								<SliderTrack class="h-1 rounded-full bg-white/15">
									<SliderIndicator class="rounded-full bg-white group-hover:bg-flixer-accent" />
									<SliderThumb :aria-label="t('music.volume')" class="size-3 rounded-full border-0 bg-white opacity-0 transition-opacity group-hover:opacity-100" />
								</SliderTrack>
							</SliderControl>
						</Slider>
					</div>

					<div ref="moreRoot" class="relative">
						<UiButton
							variant="ghost"
							size="icon-sm"
							pill
							icon="lucide:ellipsis"
							:class="moreOpen || player.musicSettings.value.eqEnabled || player.sleepTimerMode.value ? 'text-flixer-accent' : 'text-white/75'"
							:aria-label="t('home.nav.more')"
							:aria-expanded="moreOpen"
							aria-haspopup="menu"
							@click="moreOpen = !moreOpen"
						/>

						<div
							v-if="moreOpen"
							role="menu"
							class="absolute bottom-full right-0 mb-3 w-64 rounded-xl border border-white/12 bg-flixer-surface/95 p-2 text-xs text-white shadow-2xl backdrop-blur-2xl"
						>
							<Button type="button" role="menuitem" class="flex h-auto w-full items-center justify-between rounded-lg border-0 bg-transparent px-3 py-2 text-left font-normal hover:bg-white/10" @click="openEqualizer">
								<span class="flex items-center gap-2.5">
									<Icon icon="lucide:sliders-horizontal" class="size-4 text-flixer-muted" aria-hidden="true" />
									{{ t("music.audioEffects") }}
								</span>
								<span v-if="player.musicSettings.value.eqEnabled" class="size-2 rounded-full bg-flixer-accent"></span>
							</Button>

							<Button type="button" role="menuitem" class="flex h-auto w-full items-center justify-start gap-2.5 rounded-lg border-0 bg-transparent px-3 py-2 text-left font-normal hover:bg-white/10" @click="addCurrentToPlaylist">
								<Icon icon="lucide:plus" class="size-4 text-flixer-muted" aria-hidden="true" />
								{{ t("social.addToPlaylist") }}
							</Button>

							<Button
								v-if="canParty"
								type="button"
								role="menuitem"
								:disabled="partyBusy"
								class="flex h-auto w-full items-center justify-start gap-2.5 rounded-lg border-0 bg-transparent px-3 py-2 text-left font-normal hover:bg-white/10 disabled:opacity-50"
								@click="onParty"
							>
								<Icon icon="lucide:users-round" class="size-4" :class="hostingListen ? 'text-flixer-accent' : 'text-flixer-muted'" aria-hidden="true" />
								{{ hostingListen ? t("party.copyLink") : t("party.startListen") }}
							</Button>

							<div class="my-1.5 border-t border-white/10 pt-1.5">
								<p class="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-flixer-muted">{{ t("music.audioQuality") }}</p>
								<div class="flex flex-wrap gap-1 px-2 py-1">
									<UiButton
										:variant="player.audioBitrate.value === ORIGINAL_AUDIO_QUALITY ? 'accent' : 'secondary'"
										size="xs"
										class="h-6 px-2 text-[11px]"
										@click="player.setAudioBitrate(ORIGINAL_AUDIO_QUALITY)"
									>
										{{ t("music.audioOriginal") }}
									</UiButton>
									<UiButton
										v-for="bitrate in AUDIO_BITRATES"
										:key="bitrate"
										:variant="player.audioBitrate.value === bitrate ? 'accent' : 'secondary'"
										size="xs"
										class="h-6 px-2 text-[11px]"
										@click="player.setAudioBitrate(bitrate)"
									>
										{{ bitrate }}k
									</UiButton>
								</div>
							</div>

							<div class="my-1.5 border-t border-white/10 pt-1.5">
								<p class="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-flixer-muted">{{ t("music.sleepTimer") }}</p>
								<div class="flex flex-wrap gap-1 px-2 py-1">
									<UiButton v-for="mins in [15, 30, 60]" :key="mins" variant="secondary" size="xs" class="h-6 px-2 text-[11px]" @click="selectSleepTimer(mins)">
										{{ mins }}m
									</UiButton>
									<UiButton variant="secondary" size="xs" class="h-6 px-2 text-[11px]" @click="selectSleepTimer('end_of_track')">
										{{ t("music.endOfTrack") }}
									</UiButton>
									<UiButton v-if="player.sleepTimerMode.value" variant="ghost" size="xs" class="h-6 bg-flixer-accent/20 px-2 text-[11px] text-flixer-accent hover:bg-flixer-accent/30" @click="selectSleepTimer(null)">
										{{ t("music.cancelSleepTimer") }}
									</UiButton>
								</div>
							</div>
						</div>
					</div>

					<UiButton
						v-if="!current?.isAudiobook"
						variant="ghost"
						size="icon-sm"
						pill
						icon="lucide:x"
						:aria-label="t('music.close')"
						@click="player.stop()"
					/>
				</div>
			</div>
		</div>
		<MusicQueueDrawer v-if="queueOpen" @close="queueOpen = false" />
	</div>
</template>

<style>
html.tv-has-rail .tv-mini-player {
	left: var(--tv-rail-size, 5rem);
	bottom: 0;
	padding: 0 1.5rem 1rem;
}

html.flixer-tv .tv-mini-player>div {
	backdrop-filter: none;
}

html.flixer-tv.has-mini-player body {
	padding-bottom: 7rem;
}
</style>
