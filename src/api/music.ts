import { api } from "./client";
import type { QueueTrack, RepeatMode } from "../composables/useAudioPlayer";

export interface AudioAnalysis {
	trackGainDb?: number;
	trackPeak?: number;
	albumGainDb?: number;
	albumPeak?: number;
	lufs?: number;
}

export interface MusicQueueState {
	currentIndex: number;
	positionSeconds: number;
	shuffle: boolean;
	repeatMode: RepeatMode;
}

export interface MusicQueueResponse {
	items: (QueueTrack & { entryId: string; durationSeconds?: number | null; sourceContext?: string | null })[];
	state: MusicQueueState;
}

export interface MusicRadioParams {
	seedTrackId?: string;
	seedAlbumId?: string;
	seedArtistId?: string;
	genre?: string;
	limit?: number;
	excludeIds?: string[];
}

export async function getMusicQueue(): Promise<MusicQueueResponse> {
	const { data } = await api.get<MusicQueueResponse>("/music/queue");
	return data;
}

export async function replaceMusicQueue(
	items: { itemId: string; sourceContext?: string | null }[],
	state?: Partial<MusicQueueState>,
): Promise<MusicQueueResponse> {
	const { data } = await api.put<MusicQueueResponse>("/music/queue", { items, ...state });
	return data;
}

export async function addMusicQueueItems(
	itemIds: string[],
	mode: "next" | "end" = "end",
	sourceContext?: string | null,
): Promise<MusicQueueResponse> {
	const { data } = await api.post<MusicQueueResponse>("/music/queue/items", { itemIds, mode, sourceContext });
	return data;
}

export async function removeMusicQueueEntry(entryId: string): Promise<MusicQueueResponse> {
	const { data } = await api.delete<MusicQueueResponse>(`/music/queue/items/${encodeURIComponent(entryId)}`);
	return data;
}

export async function reorderMusicQueue(entryIds: string[]): Promise<MusicQueueResponse> {
	const { data } = await api.put<MusicQueueResponse>("/music/queue/order", { entryIds });
	return data;
}

export async function updateMusicQueueState(state: Partial<MusicQueueState>): Promise<MusicQueueState> {
	const { data } = await api.patch<MusicQueueState>("/music/queue/state", state);
	return data;
}

export async function saveMusicQueueAsPlaylist(name: string, isPublic = false): Promise<{ id: string; name: string; itemCount: number }> {
	const { data } = await api.post<{ id: string; name: string; itemCount: number }>("/music/queue/save-playlist", { name, isPublic });
	return data;
}

export async function getMusicRadio(params: MusicRadioParams): Promise<QueueTrack[]> {
	const search = new URLSearchParams();
	if (params.seedTrackId) search.set("seedTrackId", params.seedTrackId);
	if (params.seedAlbumId) search.set("seedAlbumId", params.seedAlbumId);
	if (params.seedArtistId) search.set("seedArtistId", params.seedArtistId);
	if (params.genre) search.set("genre", params.genre);
	if (params.limit) search.set("limit", String(params.limit));
	for (const id of params.excludeIds ?? []) search.append("excludeIds", id);
	const { data } = await api.get<{ tracks: QueueTrack[] }>(`/music/radio?${search.toString()}`);
	return data.tracks;
}

export type KaraokeJobStatus = "idle" | "processing" | "ready" | "failed";

export interface KaraokeStatusResponse {
	itemId: string;
	status: KaraokeJobStatus;
	progress: number;
	error: string | null;
	model: string | null;
	chunksReady?: number[];
	totalChunks?: number | null;
	chunkDurationSeconds?: number;
	durationSeconds?: number | null;
	chunkIndex?: number;
	startSeconds?: number;
}

export async function prepareKaraoke(itemId: string, startSeconds = 0): Promise<KaraokeStatusResponse> {
	const { data } = await api.post<KaraokeStatusResponse>(`/music/karaoke/${encodeURIComponent(itemId)}/prepare`, { startSeconds });
	return data;
}

export async function getKaraokeStatus(itemId: string): Promise<KaraokeStatusResponse> {
	const { data } = await api.get<KaraokeStatusResponse>(`/music/karaoke/${encodeURIComponent(itemId)}/status`);
	return data;
}

export function buildKaraokeStemUrl(itemId: string, stem: "vocals" | "instrumental", token: string | null): string {
	const baseUrl = (api.defaults.baseURL ?? "/api").replace(/\/+$/, "");
	const url = `${baseUrl}/music/karaoke/${encodeURIComponent(itemId)}/stems/${stem}`;
	return token ? `${url}?token=${encodeURIComponent(token)}` : url;
}

export function buildKaraokeChunkUrl(itemId: string, chunkIndex: number, stem: "vocals" | "instrumental", token: string | null): string {
	const baseUrl = (api.defaults.baseURL ?? "/api").replace(/\/+$/, "");
	const url = `${baseUrl}/music/karaoke/${encodeURIComponent(itemId)}/chunks/${chunkIndex}/${stem}`;
	return token ? `${url}?token=${encodeURIComponent(token)}` : url;
}
