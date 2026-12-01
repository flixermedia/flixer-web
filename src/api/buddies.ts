/** Buddy Server federation management API client. */

import { api } from "./client";

export type BuddyServerStatus = "pending_approval" | "pending_remote" | "connected" | "disconnected" | "revoked";

export interface BuddyLocalIdentity {
	serverId: string;
	name: string;
	publicKey: string;
	keyFingerprint: string;
	advertisedEndpoint: string | null;
	version: string;
	capabilities: string[];
}

export interface BuddyMetadataSyncPolicy {
	allowImages: boolean;
	allowTrickplay: boolean;
	allowThemes: boolean;
	allowDescriptions: boolean;
	allowSegments: boolean;
	requireAttribution: boolean;
}

export interface BuddyPermission {
	sharingEnabled: boolean;
	allowCatalogueVisibility: boolean;
	allowRemotePlayback: boolean;
	allowTranscoding: boolean;
	maxConcurrentStreams: number | null;
	sharedLibraryIds: string[];
	allowUserFederation: boolean;
	allowMessaging: boolean;
	allowWatchParties: boolean;
	allowCalls: boolean;
	allowFederatedPayments: boolean;
	allowMetadataSync: boolean;
	metadataSyncPolicy: BuddyMetadataSyncPolicy;
	allowMediaDiscovery: boolean;
	allowMediaTransfer: boolean;
	mediaTransferApproval: "auto" | "approval_required";
	transferLibraryIds: string[];
	updatedAt: string;
}

export interface BuddyServer {
	id: string;
	remoteServerId: string;
	name: string;
	advertisedEndpoint: string;
	publicKey: string;
	keyFingerprint: string;
	version: string | null;
	capabilities: string[];
	status: BuddyServerStatus;
	lastSeenAt: string | null;
	lastError: string | null;
	consecutiveFailures: number;
	nextRetryAt: string | null;
	createdAt: string;
	updatedAt: string;
	permissions: BuddyPermission;
}

export interface BuddyInvitation {
	id: string;
	label: string | null;
	createdByUserId: string | null;
	expiresAt: string;
	maxUses: number;
	usesCount: number;
	revokedAt: string | null;
	status: "active" | "expired" | "exhausted" | "revoked";
	createdAt: string;
}

export interface BuddyAuditLog {
	id: string;
	buddyServerId: string | null;
	remoteServerId: string | null;
	actorUserId: string | null;
	eventType: string;
	details: Record<string, unknown>;
	createdAt: string;
}

export async function getBuddyIdentity(): Promise<BuddyLocalIdentity> {
	return (await api.get<BuddyLocalIdentity>("/admin/buddies/identity")).data;
}

export async function updateBuddyEndpoint(advertisedEndpoint: string | null): Promise<BuddyLocalIdentity> {
	return (await api.put<BuddyLocalIdentity>("/admin/buddies/identity/endpoint", { advertisedEndpoint })).data;
}

export async function listBuddyInvitations(): Promise<BuddyInvitation[]> {
	return (await api.get<BuddyInvitation[]>("/admin/buddies/invitations")).data;
}

export async function createBuddyInvitation(input: { label?: string | null; expiresInHours?: number; maxUses?: number }): Promise<{ invitation: BuddyInvitation; inviteUri: string }> {
	return (await api.post<{ invitation: BuddyInvitation; inviteUri: string }>("/admin/buddies/invitations", input)).data;
}

export async function revokeBuddyInvitation(id: string): Promise<BuddyInvitation> {
	return (await api.delete<BuddyInvitation>(`/admin/buddies/invitations/${id}`)).data;
}

export async function acceptBuddyInvitation(input: { inviteUri?: string; endpoint?: string; token?: string }): Promise<{ buddyId: string; status: string; remoteServerName: string }> {
	return (await api.post<{ buddyId: string; status: string; remoteServerName: string }>("/admin/buddies/invitations/accept", input)).data;
}

export async function listBuddies(): Promise<BuddyServer[]> {
	return (await api.get<BuddyServer[]>("/admin/buddies")).data;
}

export async function acceptPendingBuddy(id: string): Promise<BuddyServer> {
	return (await api.post<BuddyServer>(`/admin/buddies/${id}/accept`)).data;
}

export async function rejectPendingBuddy(id: string): Promise<void> {
	await api.post(`/admin/buddies/${id}/reject`);
}

export async function pingBuddy(id: string): Promise<BuddyServer> {
	return (await api.post<BuddyServer>(`/admin/buddies/${id}/ping`)).data;
}

export async function refreshBuddy(id: string): Promise<BuddyServer> {
	return (await api.post<BuddyServer>(`/admin/buddies/${id}/refresh`)).data;
}

export async function updateBuddyPermissions(id: string, input: Partial<Omit<BuddyPermission, "updatedAt">>): Promise<BuddyServer> {
	return (await api.put<BuddyServer>(`/admin/buddies/${id}/permissions`, input)).data;
}

export async function disconnectBuddy(id: string): Promise<BuddyServer> {
	return (await api.post<BuddyServer>(`/admin/buddies/${id}/disconnect`)).data;
}

export async function revokeBuddy(id: string): Promise<BuddyServer> {
	return (await api.post<BuddyServer>(`/admin/buddies/${id}/revoke`)).data;
}

export async function removeBuddy(id: string): Promise<void> {
	await api.delete(`/admin/buddies/${id}`);
}

export async function listBuddyAuditLogs(params?: { buddyServerId?: string; eventType?: string; limit?: number; offset?: number }): Promise<{ items: BuddyAuditLog[]; total: number }> {
	return (await api.get<{ items: BuddyAuditLog[]; total: number }>("/admin/buddies/audit", { params })).data;
}

export interface BuddySyncState {
	buddyServerId: string;
	state: "idle" | "syncing" | "error";
	lastSyncedAt: string | null;
	lastError: string | null;
	itemsSynced: number;
}

export interface BuddyPlaybackSession {
	id: string;
	buddyServerId: string;
	remoteUserRef: string;
	mediaItemId: string;
	expiresAt: string;
	lastHeartbeatAt: string;
	createdAt: string;
}

export async function syncBuddy(id: string, full = false): Promise<BuddySyncState> {
	return (await api.post<BuddySyncState>(`/admin/buddies/${id}/sync`, null, { params: { full } })).data;
}

export async function getBuddySyncStatus(id: string): Promise<BuddySyncState | null> {
	return (await api.get<BuddySyncState | null>(`/admin/buddies/${id}/sync-status`)).data;
}

export async function listBuddyPlaybackSessions(buddyServerId?: string): Promise<BuddyPlaybackSession[]> {
	return (await api.get<BuddyPlaybackSession[]>("/admin/buddies/playback/sessions", { params: { buddyServerId } })).data;
}

export interface BuddyNetworkPolicy {
	allowPrivateNetworks: boolean;
	allowInsecureHttp: boolean;
}

export async function getBuddyNetworkPolicy(): Promise<BuddyNetworkPolicy> {
	return (await api.get<BuddyNetworkPolicy>("/admin/buddies/settings")).data;
}

export async function updateBuddyNetworkPolicy(input: Partial<BuddyNetworkPolicy>): Promise<BuddyNetworkPolicy> {
	return (await api.put<BuddyNetworkPolicy>("/admin/buddies/settings", input)).data;
}

export async function revokeBuddyPlaybackSession(sessionId: string): Promise<void> {
	await api.delete(`/admin/buddies/playback/sessions/${sessionId}`);
}

export interface RemoteBuddyLibrary {
	id: string;
	isRemote: true;
	buddyServerId: string;
	buddyServerName: string;
	remoteLibraryId: string;
	name: string;
	type: string;
	lastSyncedAt: string | null;
}

export interface RemoteBuddyItem {
	id: string;
	isRemote: true;
	buddyServerId: string;
	buddyServerName: string;
	remoteLibraryId: string;
	remoteItemId: string;
	remoteParentId: string | null;
	type: string;
	title: string;
	sortTitle: string | null;
	year: number | null;
	seasonNumber: number | null;
	episodeNumber: number | null;
	available: boolean;
}

export interface RemoteBuddyPlaybackResponse {
	sessionId: string;
	expiresAt: string;
	title: string;
	itemType: string;
	playbackInfo: {
		playSessionId: string;
		mediaSource: {
			id: string;
			title: string;
			container: string;
			directPlay: boolean;
			streamUrl: string;
		};
		expiresAt: string;
	};
}

export async function listRemoteBuddyLibraries(): Promise<RemoteBuddyLibrary[]> {
	return (await api.get<RemoteBuddyLibrary[]>("/buddies/libraries")).data;
}

export async function listRemoteBuddyItems(params?: { buddyServerId?: string; libraryId?: string; query?: string; limit?: number; offset?: number }): Promise<{ items: RemoteBuddyItem[]; total: number }> {
	return (await api.get<{ items: RemoteBuddyItem[]; total: number }>("/buddies/items", { params })).data;
}

export async function requestRemoteBuddyPlayback(buddyId: string, remoteItemId: string): Promise<RemoteBuddyPlaybackResponse> {
	return (await api.post<RemoteBuddyPlaybackResponse>(`/buddies/${buddyId}/items/${remoteItemId}/playback-info`)).data;
}

// --- Admin-Initiated Media Sharing & Transfers ---

export interface DiscoverableBuddyMedia {
	buddyServerId: string;
	serverName: string;
	remoteItemId: string;
	title: string;
	type: string;
	year: number | null;
	overview?: string | null;
	posterUrl?: string | null;
	sizeBytes: number | null;
	contentHash: string | null;
	container: string | null;
	transferPolicy: "stream_only" | "approval_required" | "auto";
	alreadyInLibrary: boolean;
}

export interface BuddyMediaTransferDto {
	id: string;
	direction: "outbound" | "inbound";
	buddyServerId: string;
	serverName?: string;
	posterUrl?: string | null;
	remoteTransferId: string | null;
	remoteItemId: string;
	localItemId: string | null;
	targetLibraryId: string | null;
	title: string;
	itemType: string;
	status: "pending_approval" | "approved" | "rejected" | "downloading" | "completed" | "failed" | "canceled";
	bytesTransferred: string;
	totalBytes: string | null;
	error: string | null;
	createdAt: string;
}

export async function discoverBuddyShares(params?: { q?: string; type?: string; buddyServerId?: string }): Promise<DiscoverableBuddyMedia[]> {
	return (await api.get<DiscoverableBuddyMedia[]>("/admin/buddies/shares/discover", { params })).data;
}

export async function listBuddyTransfers(): Promise<BuddyMediaTransferDto[]> {
	return (await api.get<BuddyMediaTransferDto[]>("/admin/buddies/shares/transfers")).data;
}

export async function requestBuddyImport(input: { buddyServerId: string; remoteItemId: string; targetLibraryId: string; title: string; itemType: string }): Promise<BuddyMediaTransferDto> {
	return (await api.post<BuddyMediaTransferDto>("/admin/buddies/shares/request", input)).data;
}

export async function approveBuddyTransfer(transferId: string): Promise<BuddyMediaTransferDto> {
	return (await api.post<BuddyMediaTransferDto>(`/admin/buddies/shares/transfers/${encodeURIComponent(transferId)}/approve`)).data;
}

export async function rejectBuddyTransfer(transferId: string): Promise<BuddyMediaTransferDto> {
	return (await api.post<BuddyMediaTransferDto>(`/admin/buddies/shares/transfers/${encodeURIComponent(transferId)}/reject`)).data;
}

export async function cancelBuddyTransfer(transferId: string): Promise<BuddyMediaTransferDto> {
	return (await api.post<BuddyMediaTransferDto>(`/admin/buddies/shares/transfers/${encodeURIComponent(transferId)}/cancel`)).data;
}

export async function retryBuddyTransfer(transferId: string): Promise<BuddyMediaTransferDto> {
	return (await api.post<BuddyMediaTransferDto>(`/admin/buddies/shares/transfers/${encodeURIComponent(transferId)}/retry`)).data;
}
