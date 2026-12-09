<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { ModalContent, ModalRoot, ModalTitle, useModalContext } from "@kolirt/vue-modal";
import { EQ_FREQUENCIES, EQ_PRESETS, type EqBandGains, type NormalizationMode } from "../../composables/audioEngine";
import { useAudioPlayer } from "../../composables/useAudioPlayer";
import UiButton from "../ui/UiButton.vue";
import UiCheckbox from "../ui/UiCheckbox.vue";
import UiSelect from "../ui/UiSelect.vue";
import UiSlider from "../ui/UiSlider.vue";

defineOptions({ modalGroup: "default" });
const { close } = useModalContext<void>();
const { t } = useI18n();
const player = useAudioPlayer();
const settings = computed(() => player.musicSettings.value);
const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

const eqPresetOptions = computed(() => [
	...EQ_PRESETS.map((p) => ({ value: p.id, label: p.label })),
	...(settings.value.eqPreset === "custom" ? [{ value: "custom", label: "Custom" }] : []),
]);

const normalizationOptions = computed(() => [
	{ value: "off", label: t("music.normOff") },
	{ value: "track", label: t("music.normTrack") },
	{ value: "album", label: t("music.normAlbum") },
]);

function formatFreq(hz: number): string {
	return hz >= 1000 ? `${hz / 1000}k` : `${hz}`;
}

function selectPreset(presetId: string) {
	const preset = EQ_PRESETS.find((p) => p.id === presetId);
	if (!preset) return;
	player.updateMusicSettings({ eqPreset: preset.id, eqBands: [...preset.gains] as EqBandGains, eqEnabled: preset.id !== "flat" || settings.value.eqEnabled });
}

function updateBand(index: number, value: number) {
	const bands = [...settings.value.eqBands] as EqBandGains;
	bands[index] = value;
	player.updateMusicSettings({ eqPreset: "custom", eqBands: bands, eqEnabled: true });
}

function setNormalization(mode: NormalizationMode) {
	player.updateMusicSettings({ normalizationMode: mode });
}
</script>

<template>
	<ModalRoot class="flex items-center justify-center p-4">
		<ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-flixer-border bg-flixer-surface text-white shadow-2xl shadow-black/60">
			<header class="flex items-center justify-between border-b border-white/10 px-5 py-4">
				<div class="flex items-center gap-2.5">
					<Icon icon="lucide:sliders-horizontal" class="size-5 text-flixer-accent" aria-hidden="true" />
					<ModalTitle class="text-base font-semibold">{{ t("music.audioEffects") }}</ModalTitle>
				</div>
				<UiButton variant="ghost" size="icon-sm" icon="lucide:x" :aria-label="t('music.close')" @click="close()" />
			</header>

			<div class="min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
				<section class="space-y-3">
					<div class="flex flex-wrap items-center justify-between gap-3">
						<UiCheckbox
							:model-value="settings.eqEnabled"
							:label="t('music.equalizer')"
							@update:model-value="player.updateMusicSettings({ eqEnabled: $event })"
						/>
						<div class="w-40">
							<UiSelect
								size="sm"
								:model-value="settings.eqPreset"
								:options="eqPresetOptions"
								:aria-label="t('music.equalizer')"
								@update:model-value="selectPreset($event)"
							/>
						</div>
					</div>

					<div class="grid grid-cols-10 gap-2 rounded-md border border-white/10 bg-flixer-background/70 p-3">
						<div v-for="(freq, idx) in EQ_FREQUENCIES" :key="freq" class="flex flex-col items-center gap-2">
							<span class="text-[11px] tabular-nums text-flixer-muted">{{ settings.eqBands[idx] > 0 ? `+${settings.eqBands[idx]}` : settings.eqBands[idx] }}</span>
							<UiSlider
								orientation="vertical"
								:min="-12"
								:max="12"
								:step="1"
								:model-value="settings.eqBands[idx]"
								:aria-label="`${formatFreq(freq)} Hz`"
								@update:model-value="updateBand(idx, $event)"
							/>
							<span class="text-[11px] text-flixer-muted">{{ formatFreq(freq) }}</span>
						</div>
					</div>
				</section>

				<section class="grid gap-4 sm:grid-cols-2">
					<div class="space-y-2 rounded-md border border-white/10 bg-flixer-background/50 p-3.5">
						<div class="flex items-center justify-between text-sm">
							<span class="font-medium">{{ t("music.crossfade") }}</span>
							<span class="tabular-nums text-flixer-muted">{{ settings.crossfadeSeconds }}s</span>
						</div>
						<UiSlider
							:min="0"
							:max="12"
							:step="1"
							:model-value="settings.crossfadeSeconds"
							:aria-label="t('music.crossfade')"
							@update:model-value="player.updateMusicSettings({ crossfadeSeconds: $event })"
						/>
						<UiCheckbox
							:model-value="settings.gaplessEnabled"
							:label="t('music.gapless')"
							@update:model-value="player.updateMusicSettings({ gaplessEnabled: $event })"
						/>
					</div>

					<div class="space-y-2 rounded-md border border-white/10 bg-flixer-background/50 p-3.5">
						<div class="flex items-center justify-between gap-3 text-sm">
							<span class="font-medium">{{ t("music.normalization") }}</span>
							<div class="w-36">
								<UiSelect
									size="sm"
									:model-value="settings.normalizationMode"
									:options="normalizationOptions"
									:aria-label="t('music.normalization')"
									@update:model-value="setNormalization($event as NormalizationMode)"
								/>
							</div>
						</div>
						<div class="flex items-center justify-between text-xs text-flixer-muted">
							<span>{{ t("music.preamp") }}</span>
							<span class="tabular-nums">{{ settings.preampDb > 0 ? `+${settings.preampDb}` : settings.preampDb }} dB</span>
						</div>
						<UiSlider
							:min="-6"
							:max="6"
							:step="0.5"
							:model-value="settings.preampDb"
							:aria-label="t('music.preamp')"
							@update:model-value="player.updateMusicSettings({ preampDb: $event })"
						/>
					</div>
				</section>

				<section v-if="player.current.value" class="space-y-3 rounded-md border border-white/10 bg-flixer-background/50 p-3.5">
					<div class="flex items-center justify-between gap-3">
						<UiCheckbox
							:model-value="player.karaokeEnabled.value"
							:label="t('music.karaoke')"
							@update:model-value="player.toggleKaraoke()"
						/>
						<span v-if="player.karaokeEnabled.value && player.karaokeState.value === 'preparing'" class="text-xs text-amber-300">
							{{ t("music.karaokePreparing", { progress: player.karaokeProgress.value }) }}
						</span>
						<span v-else-if="player.karaokeEnabled.value" class="text-xs tabular-nums text-flixer-muted">
							{{ Math.round(player.vocalVolume.value * 100) }}%
						</span>
					</div>
					<div v-if="player.karaokeEnabled.value && player.karaokeState.value === 'preparing'" class="h-1.5 w-full overflow-hidden rounded-full bg-white/10" role="progressbar" :aria-valuenow="player.karaokeProgress.value" aria-valuemin="0" aria-valuemax="100">
						<div class="h-full rounded-full bg-amber-400 transition-all duration-300" :style="{ width: `${Math.max(4, player.karaokeProgress.value)}%` }" />
					</div>
					<div v-if="player.karaokeEnabled.value" class="space-y-1.5">
						<div class="flex items-center justify-between text-xs text-flixer-muted">
							<span>{{ t("music.vocalVolume") }}</span>
							<span class="tabular-nums">{{ Math.round(player.vocalVolume.value * 100) }}%</span>
						</div>
						<UiSlider
							:min="0"
							:max="100"
							:step="1"
							:model-value="Math.round(player.vocalVolume.value * 100)"
							:aria-label="t('music.vocalVolume')"
							@update:model-value="player.setVocalVolume($event / 100)"
						/>
					</div>
				</section>

				<section class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-white/10 bg-flixer-background/50 p-3.5">
					<span class="text-sm font-medium">{{ t("music.playbackSpeed") }}</span>
					<div class="flex flex-wrap gap-1.5">
						<UiButton
							v-for="speed in speeds"
							:key="speed"
							:variant="player.playbackRate.value === speed ? 'accent' : 'secondary'"
							size="xs"
							@click="player.setPlaybackRate(speed)"
						>
							{{ speed }}x
						</UiButton>
					</div>
				</section>
			</div>
		</ModalContent>
	</ModalRoot>
</template>
