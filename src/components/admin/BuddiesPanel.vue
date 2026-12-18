<script setup lang="ts">
import { Icon } from "@iconify/vue";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { listMediaLibraries, type MediaLibrary } from "../../api";
import {
	acceptBuddyInvitation,
	acceptPendingBuddy,
	approveBuddyTransfer,
	cancelBuddyTransfer,
	createBuddyInvitation,
	disconnectBuddy,
	discoverBuddyShares,
	getBuddyIdentity,
	getBuddyNetworkPolicy,
	getBuddySyncStatus,
	listBuddies,
	listBuddyAuditLogs,
	listBuddyInvitations,
	listBuddyPlaybackSessions,
	listBuddyTransfers,
	pingBuddy,
	refreshBuddy,
	rejectBuddyTransfer,
	rejectPendingBuddy,
	removeBuddy,
	requestBuddyImport,
	retryBuddyTransfer,
	revokeBuddy,
	revokeBuddyInvitation,
	revokeBuddyPlaybackSession,
	syncBuddy,
	updateBuddyEndpoint,
	updateBuddyNetworkPolicy,
	updateBuddyPermissions,
	type BuddyAuditLog,
	type BuddyInvitation,
	type BuddyLocalIdentity,
	type BuddyMediaTransferDto,
	type BuddyMetadataSyncPolicy,
	type BuddyNetworkPolicy,
	type BuddyPlaybackSession,
	type BuddyServer,
	type BuddyServerStatus,
	type BuddySyncState,
	type DiscoverableBuddyMedia,
} from "../../api/buddies";
import { confirmAction } from "../../composables/confirm";
import { notify } from "../../composables/notify";
import { copyToClipboard } from "../../utils/clipboard";
import UiButton from "../ui/UiButton.vue";
import AdminSection from "./AdminSection.vue";
import AdminSkeleton from "./AdminSkeleton.vue";
import AdminToggle from "./AdminToggle.vue";
import StatusPill from "./StatusPill.vue";

type BuddyTab = "buddies" | "invitations" | "shares" | "sessions" | "audit";

const activeTab = ref<BuddyTab>("buddies");
const loading = ref(true);
const busyId = ref<string | null>(null);
const copiedKey = ref<string | null>(null);

const identity = ref<BuddyLocalIdentity | null>(null);
const networkPolicy = ref<BuddyNetworkPolicy>({ allowPrivateNetworks: false, allowInsecureHttp: false });
const endpointInput = ref("");
const savingEndpoint = ref(false);

const buddies = ref<BuddyServer[]>([]);
const invitations = ref<BuddyInvitation[]>([]);
const auditLogs = ref<BuddyAuditLog[]>([]);
const playbackSessions = ref<BuddyPlaybackSession[]>([]);
const shareResults = ref<DiscoverableBuddyMedia[]>([]);
const shareTransfers = ref<BuddyMediaTransferDto[]>([]);
const shareQuery = ref("");
const shareTargetLibraryId = ref("");
const shareLoading = ref(false);
const syncStatuses = ref<Record<string, BuddySyncState | null>>({});
const libraries = ref<MediaLibrary[]>([]);
let syncPollTimer: ReturnType<typeof setInterval> | null = null;
let transferPollTimer: ReturnType<typeof setInterval> | null = null;

function resolveSharePosterUrl(url?: string | null): string | null {
	if (!url) return null;
	return url.startsWith("/api/") || url.startsWith("http") ? url : `/api/v1${url}`;
}

function formatBytes(raw?: string | number | null): string {
	const bytes = Number(raw ?? 0);
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
	const units = ["B", "KB", "MB", "GB", "TB"];
	const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
	return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function transferPercent(tr: BuddyMediaTransferDto): number {
	const total = Number(tr.totalBytes ?? 0);
	const done = Number(tr.bytesTransferred ?? 0);
	if (tr.status === "completed") return 100;
	if (!Number.isFinite(total) || total <= 0) return 0;
	return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
}

const inviteLabel = ref("");
const inviteHours = ref(24);
const inviteMaxUses = ref(1);
const creatingInvite = ref(false);
const generatedInviteUri = ref<string | null>(null);

const acceptInviteUri = ref("");
const pairingBusy = ref(false);
const showPairBox = ref(false);

const DEFAULT_METADATA_SYNC_POLICY: BuddyMetadataSyncPolicy = {
	allowImages: true,
	allowTrickplay: true,
	allowThemes: true,
	allowDescriptions: true,
	allowSegments: true,
	requireAttribution: false,
};

const editingPermissionsFor = ref<BuddyServer | null>(null);
const savingPermissions = ref(false);
const permForm = ref({
	sharingEnabled: false,
	allowCatalogueVisibility: false,
	allowRemotePlayback: false,
	allowTranscoding: false,
	maxConcurrentStreams: null as number | null,
	sharedLibraryIds: [] as string[],
	allowUserFederation: false,
	allowMessaging: false,
	allowWatchParties: false,
	allowCalls: false,
	allowFederatedPayments: false,
	allowMetadataSync: false,
	metadataSyncPolicy: { ...DEFAULT_METADATA_SYNC_POLICY },
	allowMediaDiscovery: false,
	allowMediaTransfer: false,
	mediaTransferApproval: "approval_required" as "auto" | "approval_required",
	transferLibraryIds: [] as string[],
});

const auditFilter = ref("");

const connectedCount = computed(() => buddies.value.filter((b) => b.status === "connected").length);
const pendingApprovalBuddies = computed(() => buddies.value.filter((b) => b.status === "pending_approval"));
const activeInvitesCount = computed(() => invitations.value.filter((i) => i.status === "active").length);
const filteredAuditLogs = computed(() => {
	const q = auditFilter.value.trim().toLowerCase();
	if (!q) return auditLogs.value;
	return auditLogs.value.filter((log) => log.eventType.toLowerCase().includes(q) || (log.remoteServerId ?? "").toLowerCase().includes(q));
});

function extractErrorMessage(err: unknown, fallback: string): string {
	const axiosErr = err as { response?: { data?: { message?: string } }; message?: string };
	return axiosErr?.response?.data?.message || axiosErr?.message || fallback;
}

function statusTone(status: BuddyServerStatus): "good" | "warn" | "bad" | "neutral" | "accent" {
	switch (status) {
		case "connected":
			return "good";
		case "pending_approval":
			return "warn";
		case "pending_remote":
			return "accent";
		case "revoked":
			return "bad";
		default:
			return "neutral";
	}
}

function statusLabel(status: BuddyServerStatus): string {
	switch (status) {
		case "connected":
			return "Connected";
		case "pending_approval":
			return "Needs Approval";
		case "pending_remote":
			return "Awaiting Remote";
		case "disconnected":
			return "Disconnected";
		case "revoked":
			return "Revoked";
	}
}

function inviteTone(status: BuddyInvitation["status"]): "good" | "warn" | "bad" | "neutral" {
	switch (status) {
		case "active":
			return "good";
		case "revoked":
			return "bad";
		case "expired":
			return "warn";
		default:
			return "neutral";
	}
}

async function copyText(key: string, value: string, label: string) {
	const ok = await copyToClipboard(value);
	if (ok) {
		copiedKey.value = key;
		setTimeout(() => {
			if (copiedKey.value === key) copiedKey.value = null;
		}, 2000);
		notify.success(`${label} copied to clipboard.`);
	} else {
		notify.error(`Could not copy ${label}.`);
	}
}

async function loadAll() {
	try {
		const [idRes, policyRes, buddiesRes, invitesRes, auditRes, sessionsRes, libsRes, transfersRes] = await Promise.all([
			getBuddyIdentity(),
			getBuddyNetworkPolicy(),
			listBuddies(),
			listBuddyInvitations(),
			listBuddyAuditLogs({ limit: 50 }),
			listBuddyPlaybackSessions(),
			listMediaLibraries().catch(() => [] as MediaLibrary[]),
			listBuddyTransfers().catch(() => [] as BuddyMediaTransferDto[]),
		]);
		identity.value = idRes;
		networkPolicy.value = policyRes;
		endpointInput.value = idRes.advertisedEndpoint ?? window.location.origin;
		buddies.value = buddiesRes;
		invitations.value = invitesRes;
		auditLogs.value = auditRes.items;
		playbackSessions.value = sessionsRes;
		libraries.value = libsRes;
		shareTransfers.value = transfersRes;
		syncTransferPolling();
		if (!shareTargetLibraryId.value && libsRes.length > 0) shareTargetLibraryId.value = libsRes[0]!.id;
		await refreshSyncStatuses();
	} catch (err) {
		notify.error(extractErrorMessage(err, "Failed to load Buddy Servers."));
	} finally {
		loading.value = false;
	}
}

async function refreshSyncStatuses() {
	const connected = buddies.value.filter((b) => b.status === "connected");
	if (connected.length === 0) {
		stopSyncPolling();
		return;
	}
	const entries = await Promise.all(
		connected.map(async (b) => [b.id, await getBuddySyncStatus(b.id).catch(() => null)] as const),
	);
	syncStatuses.value = Object.fromEntries(entries);
	if (Object.values(syncStatuses.value).some((s) => s?.state === "syncing")) {
		startSyncPolling();
	} else {
		stopSyncPolling();
	}
}

function startSyncPolling() {
	if (syncPollTimer) return;
	syncPollTimer = setInterval(() => {
		void refreshSyncStatuses();
	}, 2000);
}

async function searchDiscoverableShares() {
	shareLoading.value = true;
	try {
		shareResults.value = await discoverBuddyShares({ q: shareQuery.value.trim() || undefined });
	} catch (err) {
		notify.error(extractErrorMessage(err, "Failed to search discoverable Buddy media."));
	} finally {
		shareLoading.value = false;
	}
}

async function handleRequestImport(item: DiscoverableBuddyMedia) {
	if (!shareTargetLibraryId.value) {
		notify.error("Select a target local library first.");
		return;
	}
	try {
		await requestBuddyImport({
			buddyServerId: item.buddyServerId,
			remoteItemId: item.remoteItemId,
			targetLibraryId: shareTargetLibraryId.value,
			title: item.title,
			itemType: item.type,
		});
		notify.success(`Import requested for ${item.title}.`);
		shareTransfers.value = await listBuddyTransfers();
		syncTransferPolling();
	} catch (err) {
		notify.error(extractErrorMessage(err, "Failed to request media import."));
	}
}

async function handleTransferAction(action: "approve" | "reject" | "cancel" | "retry", transferId: string) {
	try {
		if (action === "approve") await approveBuddyTransfer(transferId);
		else if (action === "reject") await rejectBuddyTransfer(transferId);
		else if (action === "cancel") await cancelBuddyTransfer(transferId);
		else await retryBuddyTransfer(transferId);
		shareTransfers.value = await listBuddyTransfers();
		syncTransferPolling();
		notify.success(`Transfer ${action}d.`);
	} catch (err) {
		notify.error(extractErrorMessage(err, `Failed to ${action} transfer.`));
	}
}

function stopSyncPolling() {
	if (syncPollTimer) {
		clearInterval(syncPollTimer);
		syncPollTimer = null;
	}
	if (transferPollTimer) {
		clearInterval(transferPollTimer);
		transferPollTimer = null;
	}
}

function syncTransferPolling() {
	const active = shareTransfers.value.some((tr) => tr.status === "downloading" || tr.status === "approved");
	if (active && !transferPollTimer) {
		transferPollTimer = setInterval(async () => {
			try {
				shareTransfers.value = await listBuddyTransfers();
				if (!shareTransfers.value.some((tr) => tr.status === "downloading" || tr.status === "approved") && transferPollTimer) {
					clearInterval(transferPollTimer);
					transferPollTimer = null;
				}
			} catch {
				// Ignore transient polling errors
			}
		}, 2000);
	}
}

async function saveNetworkPolicy(patch: Partial<BuddyNetworkPolicy>) {
	try {
		networkPolicy.value = await updateBuddyNetworkPolicy(patch);
		notify.success("Federation network policy updated.");
	} catch (err) {
		notify.error(extractErrorMessage(err, "Failed to update network policy."));
	}
}

async function saveEndpoint() {
	savingEndpoint.value = true;
	try {
		identity.value = await updateBuddyEndpoint(endpointInput.value.trim() || null);
		notify.success("Advertised endpoint saved.");
	} catch (err) {
		notify.error(extractErrorMessage(err, "Failed to update endpoint."));
	} finally {
		savingEndpoint.value = false;
	}
}

async function handleCreateInvitation() {
	creatingInvite.value = true;
	try {
		if (!identity.value?.advertisedEndpoint && endpointInput.value.trim()) {
			identity.value = await updateBuddyEndpoint(endpointInput.value.trim());
		}
		const res = await createBuddyInvitation({
			label: inviteLabel.value.trim() || null,
			expiresInHours: inviteHours.value,
			maxUses: inviteMaxUses.value,
		});
		generatedInviteUri.value = res.inviteUri;
		inviteLabel.value = "";
		notify.success("Buddy invitation created.");
		void copyText("invite-uri", res.inviteUri, "Invitation URI");
		await loadAll();
	} catch (err) {
		notify.error(extractErrorMessage(err, "Failed to create invitation."));
	} finally {
		creatingInvite.value = false;
	}
}

async function handleAcceptInvite() {
	if (!acceptInviteUri.value.trim()) return;
	pairingBusy.value = true;
	try {
		const res = await acceptBuddyInvitation({ inviteUri: acceptInviteUri.value.trim() });
		acceptInviteUri.value = "";
		showPairBox.value = false;
		notify.success(`Pairing request sent to ${res.remoteServerName}.`);
		await loadAll();
	} catch (err) {
		notify.error(extractErrorMessage(err, "Failed to send pairing request."));
	} finally {
		pairingBusy.value = false;
	}
}

function openPermissions(buddy: BuddyServer) {
	if (editingPermissionsFor.value?.id === buddy.id) {
		editingPermissionsFor.value = null;
		return;
	}
	editingPermissionsFor.value = buddy;
	permForm.value = {
		sharingEnabled: buddy.permissions.sharingEnabled,
		allowCatalogueVisibility: buddy.permissions.allowCatalogueVisibility,
		allowRemotePlayback: buddy.permissions.allowRemotePlayback,
		allowTranscoding: buddy.permissions.allowTranscoding,
		maxConcurrentStreams: buddy.permissions.maxConcurrentStreams,
		sharedLibraryIds: [...buddy.permissions.sharedLibraryIds],
		allowUserFederation: buddy.permissions.allowUserFederation ?? false,
		allowMessaging: buddy.permissions.allowMessaging ?? false,
		allowWatchParties: buddy.permissions.allowWatchParties ?? false,
		allowCalls: buddy.permissions.allowCalls ?? false,
		allowFederatedPayments: buddy.permissions.allowFederatedPayments ?? false,
		allowMetadataSync: buddy.permissions.allowMetadataSync ?? false,
		metadataSyncPolicy: { ...DEFAULT_METADATA_SYNC_POLICY, ...(buddy.permissions.metadataSyncPolicy ?? {}) },
		allowMediaDiscovery: buddy.permissions.allowMediaDiscovery ?? false,
		allowMediaTransfer: buddy.permissions.allowMediaTransfer ?? false,
		mediaTransferApproval: buddy.permissions.mediaTransferApproval ?? "approval_required",
		transferLibraryIds: [...(buddy.permissions.transferLibraryIds ?? [])],
	};
}

function toggleLibrary(libraryId: string) {
	const set = new Set(permForm.value.sharedLibraryIds);
	if (set.has(libraryId)) set.delete(libraryId);
	else set.add(libraryId);
	permForm.value.sharedLibraryIds = [...set];
}

async function savePermissions() {
	if (!editingPermissionsFor.value) return;
	savingPermissions.value = true;
	try {
		await updateBuddyPermissions(editingPermissionsFor.value.id, permForm.value);
		notify.success(`Permissions updated for ${editingPermissionsFor.value.name}.`);
		editingPermissionsFor.value = null;
		await loadAll();
	} catch (err) {
		notify.error(extractErrorMessage(err, "Failed to update permissions."));
	} finally {
		savingPermissions.value = false;
	}
}

async function handleSync(buddy: BuddyServer) {
	if (syncStatuses.value[buddy.id]?.state === "syncing") return;
	busyId.value = buddy.id;
	try {
		const res = await syncBuddy(buddy.id);
		syncStatuses.value[buddy.id] = res;
		startSyncPolling();
		notify.success(`Catalogue sync started for ${buddy.name}.`);
	} catch (err) {
		notify.error(extractErrorMessage(err, "Failed to start catalogue sync."));
	} finally {
		busyId.value = null;
	}
}

async function runAction(id: string, fn: () => Promise<unknown>, successMessage?: string) {
	busyId.value = id;
	try {
		await fn();
		if (successMessage) notify.success(successMessage);
		await loadAll();
	} catch (err) {
		notify.error(extractErrorMessage(err, "Action failed."));
	} finally {
		busyId.value = null;
	}
}

async function confirmAndDisconnect(buddy: BuddyServer) {
	const ok = await confirmAction("This will pause federation communication and stop remote playback until re-paired.", {
		title: `Disconnect ${buddy.name}?`,
		confirmLabel: "Disconnect",
	});
	if (!ok) return;
	await runAction(buddy.id, () => disconnectBuddy(buddy.id), `${buddy.name} disconnected.`);
}

async function confirmAndRevoke(buddy: BuddyServer) {
	const ok = await confirmAction("This immediately blocks all authenticated requests and disables sharing with this server.", {
		title: `Revoke trust for ${buddy.name}?`,
		confirmLabel: "Revoke Trust",
		danger: true,
	});
	if (!ok) return;
	await runAction(buddy.id, () => revokeBuddy(buddy.id), `Trust revoked for ${buddy.name}.`);
}

async function confirmAndRemove(buddy: BuddyServer) {
	const ok = await confirmAction("This permanently deletes the Buddy record and cached remote catalogue metadata.", {
		title: `Remove ${buddy.name}?`,
		confirmLabel: "Remove",
		danger: true,
	});
	if (!ok) return;
	await runAction(buddy.id, () => removeBuddy(buddy.id), `${buddy.name} removed.`);
}

onMounted(() => {
	void loadAll();
});

onBeforeUnmount(() => {
	stopSyncPolling();
});
</script>

<template>
	<AdminSkeleton v-if="loading" variant="cards" />
	<div v-else class="space-y-6">
		<!-- Overview KPI Strip -->
		<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
			<div class="admin-card flex items-center gap-3 p-4">
				<div class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300">
					<Icon icon="lucide:handshake" class="size-5" />
				</div>
				<div>
					<div class="text-xs text-flixer-muted">Connected Buddies</div>
					<div class="text-xl font-semibold tracking-tight">{{ connectedCount }}</div>
				</div>
			</div>
			<div class="admin-card flex items-center gap-3 p-4">
				<div class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300">
					<Icon icon="lucide:bell-ring" class="size-5" />
				</div>
				<div>
					<div class="text-xs text-flixer-muted">Pending Approval</div>
					<div class="text-xl font-semibold tracking-tight">{{ pendingApprovalBuddies.length }}</div>
				</div>
			</div>
			<div class="admin-card flex items-center gap-3 p-4">
				<div class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-flixer-primary/20 text-flixer-accent">
					<Icon icon="lucide:ticket" class="size-5" />
				</div>
				<div>
					<div class="text-xs text-flixer-muted">Active Invitations</div>
					<div class="text-xl font-semibold tracking-tight">{{ activeInvitesCount }}</div>
				</div>
			</div>
			<div class="admin-card flex items-center gap-3 p-4">
				<div class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white">
					<Icon icon="lucide:play-circle" class="size-5" />
				</div>
				<div>
					<div class="text-xs text-flixer-muted">Active Remote Streams</div>
					<div class="text-xl font-semibold tracking-tight">{{ playbackSessions.length }}</div>
				</div>
			</div>
		</div>

		<!-- Server Identity -->
		<AdminSection title="Server Federation Identity" description="Persistent Ed25519 identity shared across all API replicas of this Flixer server." icon="lucide:fingerprint">
			<template #actions>
				<UiButton variant="primary" size="sm" icon="lucide:link" @click="showPairBox = !showPairBox">
					{{ showPairBox ? "Close Pairing" : "Pair with Buddy" }}
				</UiButton>
			</template>

			<div v-if="identity" class="space-y-4">
				<div class="grid gap-3 md:grid-cols-2">
					<div class="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/25 px-3.5 py-2.5">
						<div class="min-w-0">
							<div class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">Server ID</div>
							<div class="mt-0.5 truncate font-mono text-xs text-white/90">{{ identity.serverId }}</div>
						</div>
						<UiButton variant="ghost" size="icon-sm" :icon="copiedKey === 'serverId' ? 'lucide:check' : 'lucide:copy'" @click="copyText('serverId', identity.serverId, 'Server ID')" />
					</div>

					<div class="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/25 px-3.5 py-2.5">
						<div class="min-w-0">
							<div class="text-[11px] font-medium uppercase tracking-wider text-flixer-muted">Ed25519 Key Fingerprint</div>
							<div class="mt-0.5 truncate font-mono text-xs text-white/90">{{ identity.keyFingerprint }}</div>
						</div>
						<UiButton variant="ghost" size="icon-sm" :icon="copiedKey === 'fingerprint' ? 'lucide:check' : 'lucide:copy'" @click="copyText('fingerprint', identity.keyFingerprint, 'Key fingerprint')" />
					</div>
				</div>

				<form class="flex flex-col gap-2 sm:flex-row sm:items-end" @submit.prevent="saveEndpoint">
					<label class="flex-1 text-sm">
						<span class="mb-1 block text-xs font-medium text-flixer-muted">Advertised Endpoint</span>
						<input
							v-model="endpointInput"
							type="url"
							placeholder="https://flixer.example.com"
							class="w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-flixer-accent focus:outline-none"
						/>
					</label>
					<UiButton type="submit" variant="secondary" :loading="savingEndpoint" icon="lucide:save">Save Endpoint</UiButton>
				</form>

				<div class="grid gap-x-8 gap-y-2 border-t border-white/10 pt-3 sm:grid-cols-2">
					<AdminToggle
						:model-value="networkPolicy.allowPrivateNetworks"
						label="Allow Private / LAN Networks"
						description="Allow localhost, Docker, and RFC1918 LAN IPs (disable on public servers to block SSRF)."
						@update:model-value="(v: boolean) => saveNetworkPolicy({ allowPrivateNetworks: v })"
					/>
					<AdminToggle
						:model-value="networkPolicy.allowInsecureHttp"
						label="Allow Insecure HTTP"
						description="Allow http:// Buddy endpoints for local development instead of requiring HTTPS."
						@update:model-value="(v: boolean) => saveNetworkPolicy({ allowInsecureHttp: v })"
					/>
				</div>

				<!-- Quick Pair Drawer -->
				<div v-if="showPairBox" class="rounded-lg border border-flixer-accent/30 bg-flixer-primary/10 p-4 space-y-3">
					<div class="flex items-center gap-2 text-sm font-semibold">
						<Icon icon="lucide:sparkles" class="size-4 text-flixer-accent" />
						Accept a Buddy Invitation
					</div>
					<p class="text-xs text-flixer-muted">Paste a <code class="text-white/80">flixer-buddy://</code> invitation URI from another Flixer server to initiate mutual verification.</p>
					<div class="flex flex-col gap-2 sm:flex-row">
						<input
							v-model="acceptInviteUri"
							type="text"
							placeholder="flixer-buddy://..."
							class="flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-2 font-mono text-xs text-white placeholder:text-white/30 focus:border-flixer-accent focus:outline-none"
						/>
						<UiButton variant="primary" :loading="pairingBusy" :disabled="!acceptInviteUri.trim()" icon="lucide:send" @click="handleAcceptInvite">
							Send Pairing Request
						</UiButton>
					</div>
				</div>
			</div>
		</AdminSection>

		<!-- Sub-navigation Tabs -->
		<div class="flex flex-wrap gap-2 border-b border-white/10 pb-3">
			<UiButton
				:variant="activeTab === 'buddies' ? 'primary' : 'ghost'"
				size="sm"
				icon="lucide:server"
				@click="activeTab = 'buddies'"
			>
				Buddies ({{ buddies.length }})
			</UiButton>
			<UiButton
				:variant="activeTab === 'invitations' ? 'primary' : 'ghost'"
				size="sm"
				icon="lucide:ticket"
				@click="activeTab = 'invitations'"
			>
				Invitations ({{ invitations.length }})
			</UiButton>
			<UiButton
				:variant="activeTab === 'shares' ? 'primary' : 'ghost'"
				size="sm"
				icon="lucide:download-cloud"
				@click="activeTab = 'shares'"
			>
				Discover &amp; Share ({{ shareTransfers.length }})
			</UiButton>
			<UiButton
				:variant="activeTab === 'sessions' ? 'primary' : 'ghost'"
				size="sm"
				icon="lucide:activity"
				@click="activeTab = 'sessions'"
			>
				Playback Sessions ({{ playbackSessions.length }})
			</UiButton>
			<UiButton
				:variant="activeTab === 'audit' ? 'primary' : 'ghost'"
				size="sm"
				icon="lucide:scroll-text"
				@click="activeTab = 'audit'"
			>
				Audit Log ({{ auditLogs.length }})
			</UiButton>
		</div>

		<!-- TAB: BUDDIES -->
		<template v-if="activeTab === 'buddies'">
			<AdminSection v-if="pendingApprovalBuddies.length > 0" title="Incoming Pairing Requests" description="Review and explicitly accept or reject servers requesting to pair with you." icon="lucide:user-plus">
				<div class="space-y-3">
					<div v-for="buddy in pendingApprovalBuddies" :key="buddy.id" class="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
						<div>
							<div class="flex items-center gap-2">
								<span class="font-semibold text-white">{{ buddy.name }}</span>
								<StatusPill tone="warn">Needs Approval</StatusPill>
							</div>
							<div class="mt-1 text-xs text-white/70">{{ buddy.advertisedEndpoint }}</div>
							<div class="mt-0.5 font-mono text-[11px] text-white/50">{{ buddy.keyFingerprint }}</div>
						</div>
						<div class="flex items-center gap-2">
							<UiButton variant="primary" size="sm" :loading="busyId === buddy.id" icon="lucide:check" @click="runAction(buddy.id, () => acceptPendingBuddy(buddy.id), `${buddy.name} is now connected.`)">
								Accept
							</UiButton>
							<UiButton variant="danger" size="sm" :loading="busyId === buddy.id" icon="lucide:x" @click="runAction(buddy.id, () => rejectPendingBuddy(buddy.id), `Rejected pairing from ${buddy.name}.`)">
								Reject
							</UiButton>
						</div>
					</div>
				</div>
			</AdminSection>

			<AdminSection title="Buddy Servers" description="Manage connectivity, catalogue sync, and opt-in sharing permissions per Buddy." icon="lucide:server">
				<div v-if="buddies.length === 0" class="rounded-lg border border-dashed border-white/15 py-10 text-center">
					<Icon icon="lucide:handshake" class="mx-auto size-8 text-white/30" />
					<p class="mt-2 text-sm font-medium text-white/80">No Buddy servers paired yet</p>
					<p class="mt-1 text-xs text-flixer-muted">Create an invitation or paste a <code class="text-white/70">flixer-buddy://</code> URI to connect.</p>
				</div>

				<div v-else class="space-y-3">
					<div v-for="buddy in buddies" :key="buddy.id" class="rounded-lg border border-white/10 bg-black/25 p-4 transition hover:border-white/20">
						<div class="flex flex-wrap items-start justify-between gap-4">
							<div class="min-w-0 space-y-1">
								<div class="flex flex-wrap items-center gap-2.5">
									<span class="text-base font-semibold text-white">{{ buddy.name }}</span>
									<StatusPill :tone="statusTone(buddy.status)">{{ statusLabel(buddy.status) }}</StatusPill>
									<StatusPill v-if="buddy.status === 'connected'" :tone="buddy.permissions.sharingEnabled ? 'accent' : 'neutral'">
										{{ buddy.permissions.sharingEnabled ? `Sharing ${buddy.permissions.sharedLibraryIds.length} libraries` : "Sharing Off" }}
									</StatusPill>
									<StatusPill v-if="syncStatuses[buddy.id]?.state === 'syncing'" tone="accent">
										Syncing… {{ syncStatuses[buddy.id]?.itemsSynced ?? 0 }} items
									</StatusPill>
									<StatusPill v-else-if="syncStatuses[buddy.id]?.state === 'error'" tone="bad">
										Sync Error
									</StatusPill>
									<StatusPill v-else-if="syncStatuses[buddy.id]?.lastSyncedAt" tone="good">
										Synced {{ syncStatuses[buddy.id]?.itemsSynced ?? 0 }} items
									</StatusPill>
								</div>
								<div class="text-xs text-flixer-muted">
									{{ buddy.advertisedEndpoint }} · Flixer v{{ buddy.version || "?" }}
									<span v-if="buddy.lastSeenAt"> · Last seen {{ new Date(buddy.lastSeenAt).toLocaleString() }}</span>
									<span v-if="syncStatuses[buddy.id]?.lastSyncedAt"> · Last sync {{ new Date(syncStatuses[buddy.id]!.lastSyncedAt!).toLocaleString() }}</span>
								</div>
								<div v-if="syncStatuses[buddy.id]?.lastError" class="mt-1 inline-flex items-center gap-1.5 rounded bg-red-500/15 px-2 py-1 text-xs text-red-200">
									<Icon icon="lucide:alert-circle" class="size-3.5 shrink-0" />
									Sync: {{ syncStatuses[buddy.id]?.lastError }}
								</div>
								<div class="font-mono text-[11px] text-white/40">{{ buddy.keyFingerprint }}</div>
								<div v-if="buddy.lastError" class="mt-1 inline-flex items-center gap-1.5 rounded bg-red-500/15 px-2 py-1 text-xs text-red-200">
									<Icon icon="lucide:alert-circle" class="size-3.5 shrink-0" />
									{{ buddy.lastError }}
								</div>
							</div>

							<div class="flex flex-wrap items-center gap-1.5">
								<template v-if="buddy.status === 'connected'">
									<UiButton variant="secondary" size="xs" :loading="busyId === buddy.id" icon="lucide:activity" @click="runAction(buddy.id, () => pingBuddy(buddy.id), `Pinged ${buddy.name}.`)">
										Ping
									</UiButton>
									<UiButton
										variant="secondary"
										size="xs"
										:loading="busyId === buddy.id || syncStatuses[buddy.id]?.state === 'syncing'"
										:disabled="syncStatuses[buddy.id]?.state === 'syncing'"
										icon="lucide:refresh-cw"
										@click="handleSync(buddy)"
									>
										{{ syncStatuses[buddy.id]?.state === 'syncing' ? 'Syncing' : 'Sync' }}
									</UiButton>
									<UiButton variant="secondary" size="xs" :loading="busyId === buddy.id" icon="lucide:info" @click="runAction(buddy.id, () => refreshBuddy(buddy.id), `Refreshed ${buddy.name}.`)">
										Refresh
									</UiButton>
									<UiButton :variant="editingPermissionsFor?.id === buddy.id ? 'primary' : 'outline'" size="xs" icon="lucide:sliders-horizontal" @click="openPermissions(buddy)">
										Permissions
									</UiButton>
									<UiButton variant="ghost" size="xs" icon="lucide:unplug" @click="confirmAndDisconnect(buddy)">
										Disconnect
									</UiButton>
									<UiButton variant="danger" size="xs" icon="lucide:shield-off" @click="confirmAndRevoke(buddy)">
										Revoke
									</UiButton>
								</template>
								<template v-else-if="buddy.status !== 'pending_approval'">
									<UiButton variant="danger" size="xs" :loading="busyId === buddy.id" icon="lucide:trash-2" @click="confirmAndRemove(buddy)">
										Remove
									</UiButton>
								</template>
							</div>
						</div>
					</div>
				</div>
			</AdminSection>
		</template>

		<!-- TAB: INVITATIONS -->
		<template v-else-if="activeTab === 'invitations'">
			<AdminSection title="Create Buddy Invitation" description="Generate a one-time or multi-use invitation URI for another Flixer administrator." icon="lucide:ticket">
				<div class="grid gap-3 sm:grid-cols-4">
					<label class="text-xs text-flixer-muted sm:col-span-2">
						Label (optional)
						<input v-model="inviteLabel" type="text" placeholder="e.g. Friend's Home Server" class="mt-1 w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white" />
					</label>
					<label class="text-xs text-flixer-muted">
						Expires (hours)
						<input v-model.number="inviteHours" type="number" min="1" max="720" class="mt-1 w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white" />
					</label>
					<label class="text-xs text-flixer-muted">
						Max Uses
						<input v-model.number="inviteMaxUses" type="number" min="1" max="100" class="mt-1 w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white" />
					</label>
				</div>

				<div class="mt-3 flex items-center gap-3">
					<UiButton variant="primary" :loading="creatingInvite" :disabled="!identity?.advertisedEndpoint && !endpointInput.trim()" icon="lucide:plus" @click="handleCreateInvitation">
						Generate Invitation
					</UiButton>
				</div>

				<div v-if="generatedInviteUri" class="mt-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
					<div class="min-w-0">
						<div class="text-xs font-medium text-emerald-200">Share this Buddy Invitation URI:</div>
						<code class="mt-1 block truncate font-mono text-xs text-emerald-100">{{ generatedInviteUri }}</code>
					</div>
					<UiButton variant="secondary" size="sm" :icon="copiedKey === 'invite-uri' ? 'lucide:check' : 'lucide:copy'" @click="copyText('invite-uri', generatedInviteUri, 'Invitation URI')">
						Copy
					</UiButton>
				</div>

				<div v-if="invitations.length > 0" class="mt-5 overflow-x-auto">
					<table class="w-full text-left text-xs">
						<thead class="border-b border-white/10 text-flixer-muted">
							<tr>
								<th class="py-2 pr-4">Label</th>
								<th class="py-2 pr-4">Status</th>
								<th class="py-2 pr-4">Uses</th>
								<th class="py-2 pr-4">Expires</th>
								<th class="py-2 text-right">Actions</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="inv in invitations" :key="inv.id" class="border-b border-white/5">
								<td class="py-2.5 pr-4 font-medium">{{ inv.label || "—" }}</td>
								<td class="py-2.5 pr-4"><StatusPill :tone="inviteTone(inv.status)">{{ inv.status }}</StatusPill></td>
								<td class="py-2.5 pr-4">{{ inv.usesCount }} / {{ inv.maxUses }}</td>
								<td class="py-2.5 pr-4 text-flixer-muted">{{ new Date(inv.expiresAt).toLocaleString() }}</td>
								<td class="py-2.5 text-right">
									<UiButton v-if="inv.status === 'active'" variant="danger" size="xs" :loading="busyId === inv.id" @click="runAction(inv.id, () => revokeBuddyInvitation(inv.id), 'Invitation revoked.')">
										Revoke
									</UiButton>
								</td>
							</tr>
						</tbody>
					</table>
				</div>
			</AdminSection>
		</template>

		<!-- TAB: PLAYBACK SESSIONS -->
		<template v-else-if="activeTab === 'sessions'">
			<AdminSection title="Active Remote Playback Sessions" description="Active streams currently authorised for connected Buddy servers." icon="lucide:play-circle">
				<div v-if="playbackSessions.length === 0" class="py-8 text-center text-sm text-flixer-muted">No active remote playback sessions.</div>
				<div v-else class="overflow-x-auto">
					<table class="w-full text-left text-xs">
						<thead class="border-b border-white/10 text-flixer-muted">
							<tr>
								<th class="py-2 pr-4">Session ID</th>
								<th class="py-2 pr-4">Remote User</th>
								<th class="py-2 pr-4">Last Heartbeat</th>
								<th class="py-2 pr-4">Expires</th>
								<th class="py-2 text-right">Actions</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="s in playbackSessions" :key="s.id" class="border-b border-white/5">
								<td class="py-2.5 pr-4 font-mono">{{ s.id }}</td>
								<td class="py-2.5 pr-4 font-mono">{{ s.remoteUserRef }}</td>
								<td class="py-2.5 pr-4 text-flixer-muted">{{ new Date(s.lastHeartbeatAt).toLocaleString() }}</td>
								<td class="py-2.5 pr-4 text-flixer-muted">{{ new Date(s.expiresAt).toLocaleString() }}</td>
								<td class="py-2.5 text-right">
									<UiButton variant="danger" size="xs" :loading="busyId === s.id" @click="runAction(s.id, () => revokeBuddyPlaybackSession(s.id), 'Playback session revoked.')">
										Revoke
									</UiButton>
								</td>
							</tr>
						</tbody>
					</table>
				</div>
			</AdminSection>
		</template>

		<!-- TAB: DISCOVER & SHARE -->
		<template v-else-if="activeTab === 'shares'">
			<AdminSection title="Discover &amp; Import Remote Media" description="Browse media explicitly shared for discovery by connected Buddy servers and request admin-approved imports into your local library." icon="lucide:compass">
				<div class="flex flex-wrap items-center gap-2 mb-4">
					<input
						v-model="shareQuery"
						type="text"
						placeholder="Search remote titles..."
						class="flex-1 min-w-48 rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-sm text-white placeholder:text-white/30 focus:border-flixer-accent focus:outline-none"
						@keyup.enter="searchDiscoverableShares"
					/>
					<select v-model="shareTargetLibraryId" class="rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-sm text-white">
						<option v-for="lib in libraries" :key="lib.id" :value="lib.id">{{ lib.name }}</option>
					</select>
					<UiButton variant="primary" size="sm" :loading="shareLoading" icon="lucide:search" @click="searchDiscoverableShares">Search Buddies</UiButton>
				</div>
				<div v-if="shareResults.length === 0" class="py-6 text-center text-sm text-flixer-muted">Search connected Buddy servers to discover importable media.</div>
				<div v-else class="space-y-2">
					<div v-for="item in shareResults" :key="`${item.buddyServerId}:${item.remoteItemId}`" class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/25 p-3">
						<div class="flex items-start gap-3 min-w-0 flex-1">
							<img
								v-if="resolveSharePosterUrl(item.posterUrl)"
								:src="resolveSharePosterUrl(item.posterUrl)!"
								:alt="item.title"
								class="h-16 w-11 shrink-0 rounded object-cover bg-white/5 border border-white/10"
							/>
							<div v-else class="h-16 w-11 shrink-0 rounded bg-white/5 border border-white/10 flex items-center justify-center text-flixer-muted">
								<Icon icon="lucide:film" class="h-5 w-5" />
							</div>
							<div class="min-w-0 flex-1">
								<div class="font-medium text-white truncate">{{ item.title }} <span v-if="item.year" class="text-xs text-flixer-muted">({{ item.year }})</span></div>
								<div class="text-xs text-flixer-muted">
									{{ item.serverName }} · {{ item.type }} · {{ item.container || "unknown" }}
									<span v-if="item.sizeBytes">· {{ formatBytes(item.sizeBytes) }}</span>
									· Policy: {{ item.transferPolicy }}
								</div>
								<p v-if="item.overview" class="mt-1 text-xs text-flixer-muted/80 line-clamp-2">{{ item.overview }}</p>
							</div>
						</div>
						<div class="flex items-center gap-2">
							<StatusPill v-if="item.alreadyInLibrary" tone="good">In Library</StatusPill>
							<UiButton
								size="sm"
								variant="secondary"
								:disabled="item.transferPolicy === 'stream_only'"
								icon="lucide:download"
								@click="handleRequestImport(item)"
							>
								{{ item.transferPolicy === "stream_only" ? "Stream Only" : "Request Import" }}
							</UiButton>
						</div>
					</div>
				</div>
			</AdminSection>

			<AdminSection title="Media Share &amp; Transfer Queue" description="Approve incoming share requests from Buddies or monitor/cancel/retry your inbound imports." icon="lucide:arrow-left-right">
				<div v-if="shareTransfers.length === 0" class="py-6 text-center text-sm text-flixer-muted">No active or recent share transfers.</div>
				<div v-else class="space-y-2">
					<div v-for="tr in shareTransfers" :key="tr.id" class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/25 p-3">
						<div class="flex items-center gap-3 min-w-0 flex-1">
							<img
								v-if="resolveSharePosterUrl(tr.posterUrl)"
								:src="resolveSharePosterUrl(tr.posterUrl)!"
								:alt="tr.title"
								class="h-16 w-11 shrink-0 rounded object-cover bg-white/5 border border-white/10"
							/>
							<div v-else class="h-16 w-11 shrink-0 rounded bg-white/5 border border-white/10 flex items-center justify-center text-flixer-muted">
								<Icon icon="lucide:film" class="h-5 w-5" />
							</div>
							<div class="min-w-0 flex-1">
								<div class="flex flex-wrap items-center gap-2">
									<span class="font-medium text-white truncate">{{ tr.title }}</span>
									<StatusPill :tone="tr.status === 'completed' ? 'good' : tr.status === 'failed' || tr.status === 'rejected' ? 'bad' : tr.status === 'downloading' ? 'accent' : tr.status === 'pending_approval' ? 'warn' : 'neutral'">{{ tr.status }}</StatusPill>
									<span class="text-xs text-flixer-muted">{{ tr.direction }} · {{ tr.itemType }}<span v-if="tr.serverName"> · {{ tr.serverName }}</span></span>
								</div>
								<div class="mt-1 text-xs text-flixer-muted">
									<span v-if="tr.totalBytes">{{ formatBytes(tr.bytesTransferred) }} / {{ formatBytes(tr.totalBytes) }} ({{ transferPercent(tr) }}%)</span>
									<span v-if="tr.error" class="text-rose-300"> · {{ tr.error }}</span>
								</div>
								<div v-if="tr.totalBytes && (tr.status === 'downloading' || tr.status === 'completed')" class="mt-1.5 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-white/10">
									<div class="h-full bg-flixer-accent transition-all duration-300" :style="{ width: `${transferPercent(tr)}%` }" />
								</div>
							</div>
						</div>
						<div class="flex items-center gap-2">
							<UiButton v-if="tr.direction === 'outbound' && tr.status === 'pending_approval'" size="sm" variant="primary" @click="handleTransferAction('approve', tr.id)">Approve</UiButton>
							<UiButton v-if="tr.direction === 'outbound' && tr.status === 'pending_approval'" size="sm" variant="danger" @click="handleTransferAction('reject', tr.id)">Reject</UiButton>
							<UiButton v-if="tr.direction === 'inbound' && (tr.status === 'failed' || tr.status === 'pending_approval')" size="sm" variant="secondary" @click="handleTransferAction('retry', tr.id)">Retry / Check</UiButton>
							<UiButton v-if="tr.status === 'downloading' || tr.status === 'approved' || tr.status === 'pending_approval'" size="sm" variant="ghost" @click="handleTransferAction('cancel', tr.id)">Cancel</UiButton>
						</div>
					</div>
				</div>
			</AdminSection>
		</template>

		<!-- TAB: AUDIT LOG -->
		<template v-else-if="activeTab === 'audit'">
			<AdminSection title="Federation Audit Log" description="Immutable record of pairing, trust, permission, sync, and authentication events." icon="lucide:scroll-text">
				<template #actions>
					<input
						v-model="auditFilter"
						type="search"
						placeholder="Filter by event or server ID..."
						class="rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-xs text-white placeholder:text-white/30 focus:border-flixer-accent focus:outline-none"
					/>
				</template>

				<div v-if="filteredAuditLogs.length === 0" class="py-8 text-center text-sm text-flixer-muted">No matching Buddy audit events.</div>
				<div v-else class="overflow-x-auto">
					<table class="w-full text-left text-xs">
						<thead class="border-b border-white/10 text-flixer-muted">
							<tr>
								<th class="py-2 pr-4">Time</th>
								<th class="py-2 pr-4">Event</th>
								<th class="py-2 pr-4">Remote Server</th>
								<th class="py-2">Details</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="log in filteredAuditLogs" :key="log.id" class="border-b border-white/5">
								<td class="py-2.5 pr-4 whitespace-nowrap text-flixer-muted">{{ new Date(log.createdAt).toLocaleString() }}</td>
								<td class="py-2.5 pr-4"><StatusPill tone="neutral">{{ log.eventType }}</StatusPill></td>
								<td class="py-2.5 pr-4 font-mono text-white/70">{{ log.remoteServerId || "—" }}</td>
								<td class="py-2.5 font-mono text-[11px] text-flixer-muted">{{ JSON.stringify(log.details) }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</AdminSection>
		</template>

		<!-- Permissions Modal -->
		<Teleport to="body">
			<div
				v-if="editingPermissionsFor"
				class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
				@click.self="editingPermissionsFor = null"
			>
				<div class="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-white/15 bg-zinc-900 shadow-2xl">
					<div class="flex items-center justify-between border-b border-white/10 px-5 py-4">
						<div>
							<h3 class="text-base font-semibold text-white">Buddy Permissions · {{ editingPermissionsFor.name }}</h3>
							<p class="text-xs text-flixer-muted truncate">{{ editingPermissionsFor.advertisedEndpoint }}</p>
						</div>
						<button type="button" class="rounded-lg p-1.5 text-flixer-muted hover:bg-white/10 hover:text-white" @click="editingPermissionsFor = null">
							<Icon icon="lucide:x" class="size-5" />
						</button>
					</div>

					<div class="flex-1 overflow-y-auto p-5 space-y-4">
						<div v-if="editingPermissionsFor.capabilities?.length" class="flex flex-wrap items-center gap-1.5 text-xs">
							<span class="text-flixer-muted mr-1">Remote capabilities:</span>
							<span
								v-for="cap in editingPermissionsFor.capabilities"
								:key="cap"
								class="rounded border px-2 py-0.5 text-[11px]"
								:class="identity?.capabilities.includes(cap) ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-white/15 bg-white/5 text-flixer-muted'"
							>
								{{ cap }}
							</span>
						</div>

						<div class="grid gap-x-8 gap-y-1 sm:grid-cols-2">
							<AdminToggle v-model="permForm.sharingEnabled" label="Enable Sharing" description="Master switch; disable without disconnecting." />
							<AdminToggle v-model="permForm.allowCatalogueVisibility" label="Catalogue Visibility" description="Allow this Buddy to browse shared libraries." />
							<AdminToggle v-model="permForm.allowRemotePlayback" label="Remote Playback" description="Allow authorised playback sessions." />
							<AdminToggle v-model="permForm.allowTranscoding" label="Allow Transcoding" description="Permit server-side transcoding for incompatible media." />
						</div>

						<div class="border-t border-white/10 pt-3">
							<div class="text-xs font-semibold uppercase tracking-wider text-flixer-muted mb-2">Ecosystem Federation Capabilities</div>
							<div class="grid gap-x-8 gap-y-1 sm:grid-cols-2">
								<AdminToggle v-model="permForm.allowUserFederation" label="User Federation" description="Allow cross-server user discovery, profiles, friends, and presence." />
								<AdminToggle v-model="permForm.allowMessaging" label="Federated Messaging" description="Allow encrypted direct messages between users on both servers." />
								<AdminToggle v-model="permForm.allowWatchParties" label="Federated Watch Parties" description="Allow users on this Buddy to join and sync Watch Parties." />
								<AdminToggle v-model="permForm.allowCalls" label="Federated Calls" description="Allow cross-server WebRTC voice and video calls." />
								<AdminToggle v-model="permForm.allowFederatedPayments" label="Federated Payments" description="Allow redirect-based checkout for paid content hosted here." />
								<AdminToggle v-model="permForm.allowMetadataSync" label="Metadata Synchronisation" description="Allow sharing missing metadata, artwork, themes, and trickplay." />
								<AdminToggle v-model="permForm.allowMediaDiscovery" label="Admin Media Discovery" description="Allow remote admins to browse libraries for import requests." />
								<AdminToggle v-model="permForm.allowMediaTransfer" label="Admin Media Transfer" description="Permit authorised admins to import media files into their library." />
							</div>
						</div>

						<div v-if="permForm.allowMetadataSync" class="rounded-lg border border-white/10 bg-black/20 p-3 space-y-2">
							<div class="text-xs font-medium text-flixer-muted">Metadata Sync Assets Allowed</div>
							<div class="grid gap-x-8 gap-y-1 sm:grid-cols-3">
								<AdminToggle v-model="permForm.metadataSyncPolicy.allowDescriptions" label="Descriptions & Credits" />
								<AdminToggle v-model="permForm.metadataSyncPolicy.allowImages" label="Posters, Backdrops & Logos" />
								<AdminToggle v-model="permForm.metadataSyncPolicy.allowThemes" label="Theme Audio" />
								<AdminToggle v-model="permForm.metadataSyncPolicy.allowTrickplay" label="Trickplay Tiles" />
								<AdminToggle v-model="permForm.metadataSyncPolicy.allowSegments" label="Chapters & Segments" />
							</div>
						</div>

						<div v-if="permForm.allowMediaTransfer" class="rounded-lg border border-white/10 bg-black/20 p-3 space-y-2">
							<div class="text-xs font-medium text-flixer-muted">Media Transfer Approval Policy</div>
							<div class="flex flex-wrap gap-2">
								<button
									type="button"
									class="rounded-lg border px-3 py-1.5 text-xs transition"
									:class="permForm.mediaTransferApproval === 'approval_required' ? 'border-flixer-accent bg-flixer-primary/25 text-white' : 'border-white/15 bg-black/25 text-flixer-muted'"
									@click="permForm.mediaTransferApproval = 'approval_required'"
								>
									Require Admin Approval
								</button>
								<button
									type="button"
									class="rounded-lg border px-3 py-1.5 text-xs transition"
									:class="permForm.mediaTransferApproval === 'auto' ? 'border-flixer-accent bg-flixer-primary/25 text-white' : 'border-white/15 bg-black/25 text-flixer-muted'"
									@click="permForm.mediaTransferApproval = 'auto'"
								>
									Auto-Approve Transfer
								</button>
							</div>
						</div>

						<div class="grid gap-4 sm:grid-cols-2">
							<div>
								<label class="block text-xs font-medium text-flixer-muted mb-1.5">Max Concurrent Streams (blank = unlimited)</label>
								<input
									v-model.number="permForm.maxConcurrentStreams"
									type="number"
									min="1"
									max="100"
									placeholder="Unlimited"
									class="w-full max-w-xs rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-sm text-white focus:border-flixer-accent focus:outline-none"
								/>
							</div>

							<div v-if="libraries.length > 0">
								<div class="text-xs font-medium text-flixer-muted mb-1.5">Shared Libraries</div>
								<div class="flex flex-wrap gap-2">
									<button
										v-for="lib in libraries"
										:key="lib.id"
										type="button"
										class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition"
										:class="permForm.sharedLibraryIds.includes(lib.id) ? 'border-flixer-accent bg-flixer-primary/25 text-white' : 'border-white/15 bg-black/25 text-flixer-muted hover:text-white'"
										@click="toggleLibrary(lib.id)"
									>
										<Icon :icon="permForm.sharedLibraryIds.includes(lib.id) ? 'lucide:check-square' : 'lucide:square'" class="size-3.5" />
										{{ lib.name }}
									</button>
								</div>
							</div>
						</div>
					</div>

					<div class="flex items-center justify-end gap-2 border-t border-white/10 px-5 py-3.5">
						<UiButton variant="ghost" size="sm" @click="editingPermissionsFor = null">Cancel</UiButton>
						<UiButton variant="primary" size="sm" :loading="savingPermissions" icon="lucide:check" @click="savePermissions">Save Permissions</UiButton>
					</div>
				</div>
			</div>
		</Teleport>
	</div>
</template>
