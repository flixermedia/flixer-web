<script setup lang="ts">
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from "@kolirt/vue-modal";
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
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

interface TailscalePeerInfo {
	id: string;
	hostName: string;
	dnsName: string;
	tailscaleIPs: string[];
	os: string;
	online: boolean;
	exitNodeOption: boolean;
	exitNode: boolean;
}

interface TailscaleStatusView {
	installed: boolean;
	running: boolean;
	backendState: string;
	authUrl: string | null;
	self: { hostName: string; tailscaleIPs: string[] } | null;
	exitNodeId: string | null;
	exitNodeName: string | null;
	peers: TailscalePeerInfo[];
	socksUrl: string;
}

const props = defineProps<{
	mode: "flaresolverr" | "proxy";
	enabled: boolean;
	url: string;
	kind?: "tailscale" | "vpn" | "custom";
}>();

const { close, confirm } = useModalContext<{ enabled: boolean; url: string; kind?: "tailscale" | "vpn" | "custom" }>();

const draft = reactive({
	enabled: props.enabled,
	url: props.url,
	kind: props.kind ?? ("tailscale" as "tailscale" | "vpn" | "custom"),
});

const testing = ref(false);
const saving = ref(false);
const testMessage = ref<{ ok: boolean; text: string } | null>(null);

const tsStatus = ref<TailscaleStatusView | null>(null);
const tsLoading = ref(false);
const tsAuthKey = ref("");
const selectedExitNodeId = ref<string>("");
let pollTimer: ReturnType<typeof setInterval> | null = null;

const isSolver = computed(() => props.mode === "flaresolverr");
const isTailscaleManaged = computed(() => !isSolver.value && draft.kind === "tailscale" && Boolean(tsStatus.value?.installed));

const proxyKindOptions = [
	{ value: "tailscale", label: "Tailscale (Login & Exit Node)" },
	{ value: "vpn", label: "VPN (HTTP / SOCKS5)" },
	{ value: "custom", label: "Custom Proxy" },
];

const exitNodeOptions = computed(() => {
	const peers = tsStatus.value?.peers ?? [];
	const exitCapable = peers.filter((p) => p.exitNodeOption);
	const others = peers.filter((p) => !p.exitNodeOption);
	return [
		{ value: "", label: "Direct (No Exit Node)" },
		...exitCapable.map((p) => ({
			value: p.id,
			label: `${p.hostName} (${p.os || "device"} · Exit Node · ${p.online ? "Online" : "Offline"})`,
		})),
		...others.map((p) => ({
			value: p.id,
			label: `${p.hostName} (${p.os || "device"} · Not advertising exit node)`,
		})),
	];
});

function stopPolling() {
	if (pollTimer) {
		clearInterval(pollTimer);
		pollTimer = null;
	}
}

function startPolling() {
	stopPolling();
	pollTimer = setInterval(async () => {
		await loadTailscaleStatus(true);
		if (tsStatus.value?.running) {
			stopPolling();
			notify.success("Tailscale connected");
		}
	}, 2500);
}

async function loadTailscaleStatus(silent = false) {
	if (!silent) tsLoading.value = true;
	const [err, res] = await catchError(
		apiRequest<TailscaleStatusView>({ method: "GET", url: "/admin/fetcher/settings/tailscale/status" }),
	);
	if (!silent) tsLoading.value = false;
	if (!err && res) {
		tsStatus.value = res.data;
		selectedExitNodeId.value = res.data.exitNodeId ?? "";
		if (res.data.running && !draft.url) {
			draft.url = res.data.socksUrl;
		}
	}
}

async function loginTailscale() {
	tsLoading.value = true;
	const [err, res] = await catchError(
		apiRequest<TailscaleStatusView>({
			method: "POST",
			url: "/admin/fetcher/settings/tailscale/login",
			data: tsAuthKey.value.trim() ? { authKey: tsAuthKey.value.trim() } : {},
		}),
	);
	tsLoading.value = false;
	if (err) {
		notify.error(describeRequestError(err, "Failed to start Tailscale login"));
		return;
	}
	if (res) {
		tsStatus.value = res.data;
		if (res.data.running) {
			draft.url = res.data.socksUrl;
			notify.success("Tailscale connected");
		} else if (res.data.authUrl) {
			startPolling();
		}
	}
}

async function applyExitNode(exitNodeId: string) {
	selectedExitNodeId.value = exitNodeId;
	tsLoading.value = true;
	const [err, res] = await catchError(
		apiRequest<TailscaleStatusView>({
			method: "POST",
			url: "/admin/fetcher/settings/tailscale/exit-node",
			data: { exitNodeId: exitNodeId || null },
		}),
	);
	tsLoading.value = false;
	if (err) {
		notify.error(describeRequestError(err, "Failed to set Tailscale exit node"));
		return;
	}
	if (res) {
		tsStatus.value = res.data;
		draft.url = res.data.socksUrl;
		draft.enabled = Boolean(exitNodeId);
		notify.success(exitNodeId ? `Routing through ${res.data.exitNodeName || "selected device"}` : "Exit node cleared");
	}
}

async function logoutTailscale() {
	tsLoading.value = true;
	stopPolling();
	const [err, res] = await catchError(
		apiRequest<TailscaleStatusView>({ method: "POST", url: "/admin/fetcher/settings/tailscale/logout" }),
	);
	tsLoading.value = false;
	if (err) {
		notify.error(describeRequestError(err, "Failed to disconnect Tailscale"));
		return;
	}
	if (res) {
		tsStatus.value = res.data;
		selectedExitNodeId.value = "";
		draft.enabled = false;
		notify.success("Tailscale disconnected");
	}
}

async function test() {
	testing.value = true;
	testMessage.value = null;
	const url = isSolver.value ? "/admin/fetcher/settings/flaresolverr/test" : "/admin/fetcher/settings/proxy/test";
	const [err, res] = await catchError(
		apiRequest<{ ok: boolean; message: string }>({
			method: "POST",
			url,
			data: { url: draft.url.trim() },
		}),
	);
	testing.value = false;
	if (err) {
		const msg = describeRequestError(err, "Connection test failed");
		testMessage.value = { ok: false, text: msg };
		notify.error(msg);
		return;
	}
	const ok = Boolean(res?.data.ok);
	const msg = res?.data.message || (ok ? "Connected" : "Connection test failed");
	testMessage.value = { ok, text: msg };
	if (ok) notify.success(msg);
	else notify.error(msg);
}

async function save() {
	saving.value = true;
	const endpoint = isSolver.value ? "/admin/fetcher/settings/flaresolverr" : "/admin/fetcher/settings/proxy";
	const effectiveUrl = isTailscaleManaged.value && tsStatus.value?.socksUrl ? tsStatus.value.socksUrl : draft.url.trim();
	const data = isSolver.value
		? { enabled: draft.enabled, url: effectiveUrl }
		: { enabled: draft.enabled, url: effectiveUrl, kind: draft.kind };
	const [err, res] = await catchError(
		apiRequest<{ enabled: boolean; url: string; kind?: "tailscale" | "vpn" | "custom" }>({
			method: "PATCH",
			url: endpoint,
			data,
		}),
	);
	saving.value = false;
	if (err) {
		notify.error(describeRequestError(err, "Failed to save settings"));
		return;
	}
	notify.success(isSolver.value ? "FlareSolverr settings saved" : "VPN / Tailscale proxy settings saved");
	confirm(res?.data ?? data);
}

onMounted(() => {
	if (!isSolver.value) {
		void loadTailscaleStatus();
	}
});

onBeforeUnmount(stopPolling);
</script>

<template>
	<ModalRoot class="flex items-center justify-center p-4">
		<ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col rounded border border-flixer-border bg-flixer-surface p-6 text-flixer-text shadow-2xl shadow-black/60">
			<header class="flixer-modal-header flex items-start justify-between gap-3">
				<div>
					<ModalTitle class="shrink-0 text-lg font-semibold">
						{{ isSolver ? "FlareSolverr Proxy" : "VPN / Tailscale Proxy" }}
					</ModalTitle>
					<ModalDescription class="mt-1 shrink-0 text-sm leading-6 text-flixer-muted">
						{{
							isSolver
								? "Configure an optional FlareSolverr endpoint for trackers that enable Use FlareSolverr."
								: "Sign in to Tailscale and choose an exit-node device, or enter a VPN HTTP/SOCKS5 proxy URL."
						}}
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
					<AdminToggle v-model="draft.enabled" label="Enabled" />

					<div v-if="!isSolver" class="block text-xs font-medium text-flixer-muted">
						<span>Proxy Type</span>
						<UiSelect
							:model-value="draft.kind"
							class="mt-1.5"
							:options="proxyKindOptions"
							@update:model-value="draft.kind = ($event as 'tailscale' | 'vpn' | 'custom') || 'tailscale'"
						/>
					</div>

					<template v-if="isTailscaleManaged">
						<div class="rounded-lg border border-flixer-border/70 bg-flixer-background/40 p-3.5">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<div>
									<p class="text-xs font-semibold text-flixer-text">
										{{ tsStatus?.running ? `Connected as ${tsStatus.self?.hostName ?? "flixer-fetcher"}` : "Tailscale Not Connected" }}
									</p>
									<p v-if="tsStatus?.running && tsStatus.self?.tailscaleIPs?.length" class="mt-0.5 font-mono text-[11px] text-flixer-muted">
										{{ tsStatus.self.tailscaleIPs.join(", ") }} · {{ tsStatus.socksUrl }}
									</p>
									<p v-else class="mt-0.5 text-[11px] text-flixer-muted">
										Sign in to your Tailscale network to pick a device to route tracker requests through.
									</p>
								</div>
								<UiButton v-if="tsStatus?.running" type="button" size="xs" variant="danger" :disabled="tsLoading" @click="logoutTailscale">
									Disconnect
								</UiButton>
							</div>

							<div v-if="!tsStatus?.running" class="mt-3 space-y-2.5">
								<TextInput
									v-model="tsAuthKey"
									label="Auth Key (optional — leave blank for browser login)"
									name="tsAuthKey"
									type="password"
									placeholder="tskey-auth-..."
									autocomplete="off"
								/>
								<div class="flex flex-wrap items-center gap-2">
									<UiButton type="button" size="xs" variant="primary" :disabled="tsLoading" @click="loginTailscale">
										{{ tsLoading ? "Starting…" : "Sign in with Tailscale" }}
									</UiButton>
									<a
										v-if="tsStatus?.authUrl"
										:href="tsStatus.authUrl"
										target="_blank"
										rel="noopener noreferrer"
										class="inline-flex h-7 items-center rounded border border-flixer-accent/40 bg-flixer-primary/20 px-2.5 text-xs font-semibold text-flixer-accent hover:bg-flixer-primary/30"
									>
										Open Tailscale Login →
									</a>
								</div>
							</div>

							<div v-else class="mt-3 block text-xs font-medium text-flixer-muted">
								<span>Route Through Device (Exit Node)</span>
								<UiSelect
									:model-value="selectedExitNodeId"
									class="mt-1.5"
									:disabled="tsLoading"
									:options="exitNodeOptions"
									@update:model-value="applyExitNode(String($event ?? ''))"
								/>
							</div>
						</div>
					</template>

					<TextInput
						v-else
						v-model="draft.url"
						:label="isSolver ? 'FlareSolverr URL' : 'Proxy URL'"
						name="proxyUrl"
						:placeholder="isSolver ? 'http://flaresolverr:8191' : draft.kind === 'tailscale' ? 'socks5h://127.0.0.1:1055' : 'http://gluetun:8888'"
						autocomplete="off"
					/>

					<p
						v-if="testMessage"
						class="rounded border p-3 text-xs"
						:class="testMessage.ok ? 'border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200' : 'border-red-400/20 bg-red-400/[0.06] text-red-200'"
					>
						{{ testMessage.text }}
					</p>
				</div>

				<div class="flixer-modal-actions flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
					<UiButton type="button" variant="outline" :disabled="saving" @click="close()">Cancel</UiButton>
					<UiButton type="button" variant="outline" :disabled="testing || !draft.url.trim()" @click="test">
						{{ testing ? "Testing…" : "Test Connection" }}
					</UiButton>
					<UiButton type="submit" variant="primary" :disabled="saving">
						{{ saving ? "Saving…" : "Save Changes" }}
					</UiButton>
				</div>
			</form>
		</ModalContent>
	</ModalRoot>
</template>
