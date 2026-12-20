<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from "@kolirt/vue-modal";
import { computed, reactive, ref } from "vue";
import { apiRequest } from "../../api";
import { notify } from "../../composables/notify";
import { describeRequestError } from "../../composables/useProfile";
import { catchError } from "../../utils/catchError";
import TextInput from "../ui/TextInput.vue";
import UiButton from "../ui/UiButton.vue";
import UiSelect from "../ui/UiSelect.vue";
import { openAdminDocPopup } from "./adminHelp";
import AdminToggle from "./AdminToggle.vue";

defineOptions({ modalGroup: "default" });

export interface CustomIndexerInput {
	id?: string;
	name: string;
	protocol: "torznab" | "newznab" | "rss" | "module" | "cardigann";
	baseUrl: string;
	apiKey?: string;
	definitionId?: string | null;
	categories?: number[];
	priority?: number;
	enabled?: boolean;
	enableRss?: boolean;
	enableInteractiveSearch?: boolean;
	enableAutomaticSearch?: boolean;
	useFlaresolverr?: boolean;
	useProxy?: boolean;
	proxyUrl?: string | null;
}

const props = defineProps<{
	indexer?: CustomIndexerInput;
}>();

const { close, confirm } = useModalContext<boolean>();

const editing = computed(() => Boolean(props.indexer?.id));

const draft = reactive({
	name: props.indexer?.name ?? "",
	protocol: (props.indexer?.protocol ?? "torznab") as CustomIndexerInput["protocol"],
	baseUrl: props.indexer?.baseUrl ?? "",
	apiKey: props.indexer?.apiKey ?? "",
	categoriesText: (props.indexer?.categories ?? []).join(", "),
	priority: String(props.indexer?.priority ?? 25),
	enabled: props.indexer?.enabled ?? true,
	enableRss: props.indexer?.enableRss ?? true,
	enableInteractiveSearch: props.indexer?.enableInteractiveSearch ?? true,
	enableAutomaticSearch: props.indexer?.enableAutomaticSearch ?? true,
	useFlaresolverr: props.indexer?.useFlaresolverr ?? false,
	useProxy: props.indexer?.useProxy ?? false,
	proxyUrl: props.indexer?.proxyUrl ?? "",
});

const saving = ref(false);

const protocolOptions = [
	{ value: "torznab", label: "Torznab (Prowlarr / Jackett)" },
	{ value: "newznab", label: "Newznab (Usenet)" },
	{ value: "rss", label: "RSS Feed" },
	{ value: "module", label: "Built-in Module" },
];

const canSave = computed(() => Boolean(draft.name.trim() && draft.baseUrl.trim()));

function parseCategories(raw: string): number[] {
	return raw
		.split(/[,\s]+/)
		.map((s) => Number.parseInt(s.trim(), 10))
		.filter((n) => Number.isFinite(n) && n > 0);
}

async function save() {
	if (!canSave.value) return;
	saving.value = true;
	const priorityNum = Number.parseInt(draft.priority, 10);
	const payload: CustomIndexerInput = {
		name: draft.name.trim(),
		protocol: draft.protocol,
		baseUrl: draft.baseUrl.trim(),
		categories: parseCategories(draft.categoriesText),
		priority: Number.isFinite(priorityNum) ? priorityNum : 25,
		enabled: draft.enabled,
		enableRss: draft.enableRss,
		enableInteractiveSearch: draft.enableInteractiveSearch,
		enableAutomaticSearch: draft.enableAutomaticSearch,
		useFlaresolverr: draft.useFlaresolverr,
		useProxy: draft.useProxy,
		proxyUrl: draft.proxyUrl.trim() || null,
	};
	if (draft.apiKey.trim()) {
		payload.apiKey = draft.apiKey.trim();
	}

	const [err] = await catchError(
		apiRequest({
			method: editing.value ? "PATCH" : "POST",
			url: editing.value ? `/admin/fetcher/indexers/${props.indexer!.id}` : "/admin/fetcher/indexers",
			data: payload,
		}),
	);
	saving.value = false;
	if (err) {
		notify.error(describeRequestError(err, "Failed to save tracker"));
		return;
	}
	notify.success(editing.value ? `Updated ${payload.name}` : `Added ${payload.name}`);
	confirm(true);
}
</script>

<template>
	<ModalRoot class="flex items-center justify-center p-4">
		<ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col rounded border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
			<header class="flixer-modal-header flex items-start justify-between gap-3">
				<div>
					<ModalTitle class="shrink-0 text-lg font-semibold">
						{{ editing ? `Edit Tracker: ${props.indexer?.name}` : "Add Custom Tracker / Indexer" }}
					</ModalTitle>
					<ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">
						Configure a custom Torznab, Newznab, or RSS feed indexer, or customize an existing tracker.
					</ModalDescription>
				</div>
				<a
					href="/admin/docs/fetcherIndexers"
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border border-flixer-border/40 bg-flixer-surface/60 text-flixer-muted transition hover:border-flixer-accent/40 hover:bg-flixer-primary/15 hover:text-flixer-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-flixer-accent"
					title="Open Trackers & Indexers documentation"
					aria-label="Open Trackers & Indexers documentation"
					@click.prevent="openAdminDocPopup('fetcherIndexers')"
				>
					<Icon icon="lucide:help-circle" class="size-3.5" aria-hidden="true" />
				</a>
			</header>

			<form class="flixer-modal-form mt-5" @submit.prevent="save">
				<div class="flixer-modal-form-body gap-4">
					<div class="grid gap-4 sm:grid-cols-2">
						<TextInput
							v-model="draft.name"
							label="Name"
							name="indexerName"
							placeholder="My Prowlarr / Custom Tracker"
							required
							autocomplete="off"
						/>
						<div class="block text-xs font-medium text-flixer-muted">
							<span>Protocol</span>
							<UiSelect
								:model-value="draft.protocol"
								class="mt-1.5"
								:disabled="editing && props.indexer?.protocol === 'module'"
								:options="protocolOptions"
								@update:model-value="draft.protocol = ($event as CustomIndexerInput['protocol']) || 'torznab'"
							/>
						</div>
						<TextInput
							v-model="draft.baseUrl"
							label="Base / Feed URL"
							name="indexerUrl"
							placeholder="http://prowlarr:9696/1/api"
							required
							autocomplete="off"
						/>
						<TextInput
							v-model="draft.apiKey"
							label="API Key (optional)"
							name="indexerApiKey"
							type="password"
							:placeholder="editing ? 'Leave blank to keep existing key' : 'Optional API key'"
							autocomplete="new-password"
						/>
						<TextInput
							v-model="draft.categoriesText"
							label="Categories (comma-separated IDs, optional)"
							name="indexerCategories"
							placeholder="2000, 5000, 3000"
							autocomplete="off"
						/>
						<TextInput
							v-model="draft.priority"
							label="Priority (1–50, lower runs first)"
							name="indexerPriority"
							type="number"
							autocomplete="off"
						/>
					</div>

					<TextInput
						v-model="draft.proxyUrl"
						label="Custom Proxy URL Override (optional — uses global VPN/Tailscale if blank)"
						name="indexerProxyUrl"
						placeholder="socks5h://127.0.0.1:1055 or http://gluetun:8888"
						autocomplete="off"
					/>

					<div class="grid gap-1 sm:grid-cols-2">
						<AdminToggle v-model="draft.enabled" label="Enabled" />
						<AdminToggle v-model="draft.enableRss" label="Enable RSS Sync" />
						<AdminToggle v-model="draft.enableInteractiveSearch" label="Interactive Search" />
						<AdminToggle v-model="draft.enableAutomaticSearch" label="Automatic Search" />
						<AdminToggle v-model="draft.useFlaresolverr" label="Use FlareSolverr" />
						<AdminToggle v-model="draft.useProxy" label="Use VPN / Tailscale Proxy" />
					</div>
				</div>

				<div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
					<UiButton type="button" variant="outline" :disabled="saving" @click="close()">Cancel</UiButton>
					<UiButton type="submit" variant="primary" :disabled="saving || !canSave">
						{{ saving ? "Saving…" : editing ? "Save Changes" : "Add Tracker" }}
					</UiButton>
				</div>
			</form>
		</ModalContent>
	</ModalRoot>
</template>
