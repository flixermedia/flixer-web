<script setup lang="ts">
import { Radio, RadioGroup } from "@ui-sdk/vue/radio";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from "@kolirt/vue-modal";
import type { DownloadQuality } from "../composables/useOfflineDownloads";
import UiButton from "./ui/UiButton.vue";
import UiCheckbox from "./ui/UiCheckbox.vue";

defineOptions({ modalGroup: "default" });
const props = defineProps<{ title: string; allowOriginal?: boolean }>();
const { close, confirm } = useModalContext<DownloadQuality>();
const { t } = useI18n();

const STORAGE_KEY = "flixer.defaultDownloadQuality";
const stored = localStorage.getItem(STORAGE_KEY);
const selected = ref<DownloadQuality>(stored === "original" || stored === "1080" || stored === "720" || stored === "480" ? (stored === "original" ? "original" : (Number(stored) as 1080 | 720 | 480)) : 720);
const remember = ref(false);

const options: { value: DownloadQuality; labelKey: string; hintKey: string }[] = [
	...(props.allowOriginal !== false ? [{ value: "original" as const, labelKey: "downloads.qualityOriginal", hintKey: "downloads.qualityOriginalHint" }] : []),
	{ value: 1080, labelKey: "downloads.quality1080", hintKey: "downloads.quality1080Hint" },
	{ value: 720, labelKey: "downloads.quality720", hintKey: "downloads.quality720Hint" },
	{ value: 480, labelKey: "downloads.quality480", hintKey: "downloads.quality480Hint" },
];

function submit() {
	if (remember.value) {
		localStorage.setItem(STORAGE_KEY, String(selected.value));
	}
	confirm(selected.value);
}
</script>

<template>
	<ModalRoot class="flex items-center justify-center p-4">
		<ModalContent class="flixer-modal-card flex w-full max-w-md flex-col rounded-lg border border-flixer-border bg-flixer-surface p-6 text-white shadow-2xl shadow-black/60">
			<header class="mb-4">
				<ModalTitle class="text-lg font-semibold">{{ t("downloads.chooseQuality") }}</ModalTitle>
				<ModalDescription class="mt-1 truncate text-sm text-flixer-muted">{{ title }}</ModalDescription>
			</header>

			<RadioGroup
				:model-value="String(selected)"
				class="space-y-2"
				@update:model-value="selected = $event === 'original' ? 'original' : (Number($event) as 1080 | 720 | 480)"
			>
				<label
					v-for="opt in options"
					:key="String(opt.value)"
					class="flex cursor-pointer items-center justify-between rounded-md border px-3.5 py-2.5 transition"
					:class="selected === opt.value ? 'border-flixer-accent bg-flixer-accent/15' : 'border-white/10 bg-flixer-background/50 hover:bg-white/5'"
				>
					<div>
						<p class="text-sm font-medium">{{ t(opt.labelKey) }}</p>
						<p class="text-xs text-flixer-muted">{{ t(opt.hintKey) }}</p>
					</div>
					<Radio :value="String(opt.value)" class="size-4 rounded-full border border-white/40 data-checked:border-flixer-accent data-checked:bg-flixer-accent" />
				</label>
			</RadioGroup>

			<div class="mt-4">
				<UiCheckbox v-model="remember" :label="t('downloads.rememberQuality')" />
			</div>

			<div class="mt-6 flex justify-end gap-2">
				<UiButton variant="outline" @click="close()">
					{{ t("common.cancel") }}
				</UiButton>
				<UiButton variant="accent" @click="submit">
					{{ t("downloads.startDownload") }}
				</UiButton>
			</div>
		</ModalContent>
	</ModalRoot>
</template>
