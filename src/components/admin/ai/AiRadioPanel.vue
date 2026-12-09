<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { AiAdminConfiguration, AiAdminStatus } from "../../../api/admin";
import AdminSection from "../AdminSection.vue";
import RadioAiPanel from "../radio/RadioAiPanel.vue";
import UiButton from "../../ui/UiButton.vue";

const props = defineProps<{
	status: AiAdminStatus | null;
	configuration: AiAdminConfiguration;
	saving: boolean;
	downloadingTarget: string | null;
}>();

const emit = defineEmits<{
	updateConfiguration: [next: AiAdminConfiguration];
	downloadModel: [target: "radio_dj"];
	notifyError: [message: string];
}>();

const { t } = useI18n();
const djIdleUnloadInput = ref(String(props.configuration.radioDjIdleUnloadSeconds ?? 300));

watch(
	() => props.configuration.radioDjIdleUnloadSeconds,
	(value) => {
		djIdleUnloadInput.value = String(value ?? 300);
	},
);

function saveDjIdleUnload() {
	const parsed = Number.parseInt(djIdleUnloadInput.value, 10);
	if (!Number.isInteger(parsed) || parsed < 0 || parsed > 86400) {
		emit("notifyError", "Idle unload timeout must be between 0 and 86400 seconds.");
		return;
	}
	emit("updateConfiguration", { ...props.configuration, radioDjIdleUnloadSeconds: parsed });
}
</script>

<template>
	<div class="space-y-4">
		<AdminSection title="Radio AI Runtime &amp; Lifecycle" description="Monitor local LLM / Piper TTS availability and configure model memory lifecycle." icon="lucide:radio">
			<template #actions>
				<UiButton variant="outline" size="xs" :disabled="downloadingTarget !== null" @click="emit('downloadModel', 'radio_dj')">
					{{ downloadingTarget === "radio_dj" ? "Loading…" : status?.service?.radioDj?.modelFilePresent ? "Reload DJ LLM" : "Load DJ LLM" }}
				</UiButton>
			</template>

			<div class="space-y-4">
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
						<span class="block text-xs text-flixer-muted">Radio DJ (LLM)</span>
						<span class="mt-1 block text-sm font-semibold">
							{{ status?.service?.radioDj?.modelLoaded ? "Loaded" : status?.service?.radioDj?.modelFilePresent ? "Idle (on-demand)" : "Not downloaded" }}
						</span>
					</div>
					<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
						<span class="block text-xs text-flixer-muted">llama.cpp</span>
						<span class="mt-1 block text-sm font-semibold">{{ status?.service?.radioDj?.llamaCppAvailable ? "Available" : "Unavailable" }}</span>
					</div>
					<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
						<span class="block text-xs text-flixer-muted">Piper TTS</span>
						<span class="mt-1 block text-sm font-semibold">{{ status?.service?.radioTts?.piperAvailable ? "Available" : "Unavailable" }}</span>
					</div>
					<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-3.5">
						<span class="block text-xs text-flixer-muted">Loaded voices</span>
						<span class="mt-1 block text-sm font-semibold truncate">
							{{ (status?.service?.radioTts?.loadedVoices?.length ?? 0) > 0 ? status?.service?.radioTts?.loadedVoices?.join(", ") : "None" }}
						</span>
					</div>
				</div>

				<div class="rounded-xl border border-flixer-border/70 bg-flixer-background/40 p-4">
					<label class="block max-w-md">
						<span class="text-sm font-medium">DJ LLM idle unload timeout</span>
						<span class="mt-1 block text-xs text-flixer-muted">Seconds of inactivity before unloading SmolLM2 from memory (0 = keep loaded).</span>
						<div class="mt-2 flex items-center gap-2">
							<input
								v-model="djIdleUnloadInput"
								type="number"
								min="0"
								max="86400"
								step="30"
								:disabled="saving || !status"
								class="w-24 rounded border border-flixer-border bg-flixer-background px-3 py-2 text-sm text-flixer-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent disabled:opacity-50"
							/>
							<span class="text-sm text-flixer-muted">s</span>
							<UiButton variant="outline" size="xs" :disabled="saving || !status" @click="saveDjIdleUnload">{{ t("common.save") }}</UiButton>
						</div>
					</label>
				</div>
			</div>
		</AdminSection>

		<RadioAiPanel />
	</div>
</template>
