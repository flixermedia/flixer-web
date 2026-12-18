import { api } from "./client";

export interface RadioTrackInfo {
	id: string;
	title: string;
	artist: string | null;
	album: string | null;
	year: number | null;
	durationSeconds: number | null;
	hasCover: boolean;
}

export interface RadioNowPlaying {
	stationId?: string;
	stationName: string;
	stationTagline: string;
	mode?: "auto" | "manual";
	isLive: boolean;
	listenerCount: number;
	djSpeaking: boolean;
	djTranscript: string | null;
	djGenerator: "llm" | "template" | null;
	startedAt: string | null;
	track: RadioTrackInfo | null;
}

export interface RadioStationSummary {
	id: string;
	name: string;
	description: string;
	mode?: "auto" | "manual";
	genres: string[];
	artists: string[];
	pauseWhenIdle: boolean;
	posterUrl: string;
	nowPlaying: RadioNowPlaying;
}

export interface RadioStationsResponse {
	streamToken: string;
	stations: RadioStationSummary[];
}

export interface RadioStationAdmin extends RadioStationSummary {
	enabled: boolean;
	idleGraceSeconds: number;
	libraryIds: string[];
	folderPrefixes: string[];
	posterPath: string | null;
	djEnabled: boolean;
	djFrequencyTracks: number;
	djPersona: string;
	djCustomPrompt: string;
	avoidRepeatArtist: boolean;
	genreRotationMinutes: number;
	crossfadeSeconds: number;
	audioBitrateKbps: number;
}

export interface RadioStationUpsertPayload {
	name: string;
	description?: string;
	enabled?: boolean;
	mode?: "auto" | "manual";
	pauseWhenIdle?: boolean;
	idleGraceSeconds?: number;
	genres?: string[];
	artists?: string[];
	libraryIds?: string[];
	folderPrefixes?: string[];
	djEnabled?: boolean;
	djFrequencyTracks?: number;
	djPersona?: string;
	djCustomPrompt?: string;
	avoidRepeatArtist?: boolean;
	genreRotationMinutes?: number;
	crossfadeSeconds?: number;
	audioBitrateKbps?: number;
}

export interface RadioStatusResponse {
	enabled: boolean;
	stationId?: string;
	stationName: string;
	stationTagline: string;
	nowPlaying: RadioNowPlaying;
	streamToken: string | null;
}

export interface RadioCacheStats {
	totalPhrases: number;
	reusedPhrases?: number;
	totalUses: number;
	reuseHits?: number;
	reuseRatePercent?: number;
	synthesizedChars: number;
	savedChars: number;
	totalSizeBytes?: number;
}

export interface RadioAdminStatusResponse {
	enabled: boolean;
	nowPlaying: RadioNowPlaying;
	cacheStats: RadioCacheStats;
}

export interface ElevenLabsVoice {
	voiceId: string;
	name: string;
	category: string;
	previewUrl: string | null;
	labels: Record<string, string>;
}

export interface AiTtsVoice {
	voiceId: string;
	name: string;
	language: string;
	downloaded: boolean;
}

export interface RadioCachedPhrase {
	id: string;
	phraseType: "station_opener" | "track_outro" | "bridge" | "track_intro" | "station_closer";
	text: string;
	voiceId: string;
	modelId: string;
	trackId: string | null;
	durationMs: number;
	characterCount: number;
	useCount: number;
	lastUsedAt: string;
	createdAt: string;
}

export async function listRadioStations(): Promise<RadioStationsResponse> {
	const { data } = await api.get<RadioStationsResponse>("/radio/stations");
	return data;
}

export function stationStreamUrl(stationId: string, streamToken: string): string {
	return `/api/v1/radio/stations/${encodeURIComponent(stationId)}/stream?token=${encodeURIComponent(streamToken)}`;
}

export async function getRadioTrackLyrics(trackId: string): Promise<string | null> {
	const { data } = await api.get<{ lyrics: string | null }>(`/radio/tracks/${encodeURIComponent(trackId)}/lyrics`);
	return data.lyrics;
}

export async function getRadioStatus(): Promise<RadioStatusResponse> {
	const { data } = await api.get<RadioStatusResponse>("/radio/status");
	return data;
}

export function radioStreamUrl(streamToken: string): string {
	return `/api/v1/radio/stream?token=${encodeURIComponent(streamToken)}`;
}

export async function listAdminRadioStations(): Promise<RadioStationAdmin[]> {
	const { data } = await api.get<{ stations: RadioStationAdmin[] }>("/admin/radio/stations");
	return data.stations;
}

export async function createAdminRadioStation(payload: RadioStationUpsertPayload): Promise<RadioStationAdmin> {
	const { data } = await api.post<RadioStationAdmin>("/admin/radio/stations", payload);
	return data;
}

export async function updateAdminRadioStation(id: string, payload: Partial<RadioStationUpsertPayload>): Promise<RadioStationAdmin> {
	const { data } = await api.put<RadioStationAdmin>(`/admin/radio/stations/${encodeURIComponent(id)}`, payload);
	return data;
}

export async function deleteAdminRadioStation(id: string): Promise<void> {
	await api.delete(`/admin/radio/stations/${encodeURIComponent(id)}`);
}

export async function uploadAdminRadioStationPoster(id: string, payload: { dataUrl?: string; reset?: boolean }): Promise<{ posterUrl: string }> {
	const { data } = await api.post<{ posterUrl: string }>(`/admin/radio/stations/${encodeURIComponent(id)}/poster`, payload);
	return data;
}

export async function controlAdminRadioStation(id: string, action: "start" | "skip" | "dj_break" | "skip_to_dj_cue" | "stop"): Promise<void> {
	await api.post(`/admin/radio/stations/${encodeURIComponent(id)}/control`, { action });
}

export async function getAdminRadioStatus(): Promise<RadioAdminStatusResponse> {
	const { data } = await api.get<RadioAdminStatusResponse>("/admin/radio/status");
	return data;
}

export async function controlAdminRadio(action: "skip" | "dj_break" | "skip_to_dj_cue" | "stop"): Promise<void> {
	await api.post("/admin/radio/control", { action });
}

export async function listAiTtsVoices(): Promise<AiTtsVoice[]> {
	const { data } = await api.get<{ voices: AiTtsVoice[] }>("/admin/radio/ai-tts/voices");
	return data.voices;
}

export async function testAiTtsVoice(payload: { text?: string; voiceId?: string; voiceSpeed?: number }): Promise<Blob> {
	const { data } = await api.post<Blob>("/admin/radio/ai-tts/test", payload, { responseType: "blob" });
	return data;
}

export async function listElevenLabsVoices(): Promise<ElevenLabsVoice[]> {
	const { data } = await api.get<{ voices: ElevenLabsVoice[] }>("/admin/radio/elevenlabs/voices");
	return data.voices;
}

export async function testElevenLabsVoice(payload: { text?: string; voiceId?: string; modelId?: string; voiceSpeed?: number }): Promise<Blob> {
	const { data } = await api.post<Blob>("/admin/radio/elevenlabs/test", payload, { responseType: "blob" });
	return data;
}

export async function listRadioCache(params: {
	phraseType?: string;
	search?: string;
	voiceId?: string;
	reusedOnly?: boolean;
	sortBy?: string;
	sortDir?: string;
	limit?: number;
	offset?: number;
} = {}) {
	const { data } = await api.get<{ items: RadioCachedPhrase[]; total: number; voices?: string[] }>("/admin/radio/cache", { params });
	return data;
}

export async function fetchRadioCacheAudio(id: string): Promise<Blob> {
	const { data } = await api.get<Blob>(`/admin/radio/cache/${encodeURIComponent(id)}/audio`, { responseType: "blob" });
	return data;
}

export async function deleteRadioCacheEntry(id: string): Promise<void> {
	await api.delete(`/admin/radio/cache/${encodeURIComponent(id)}`);
}

export async function clearRadioCache(): Promise<void> {
	await api.delete("/admin/radio/cache");
}

export async function pruneRadioCache(): Promise<{ removedCount: number; cacheStats: RadioCacheStats }> {
	const { data } = await api.post<{ removedCount: number; cacheStats: RadioCacheStats }>("/admin/radio/cache/prune");
	return data;
}

export interface RadioConnectInfo {
	stationId: string;
	stationName: string;
	rtmpUrl: string;
	streamKey: string;
	streamPath: string;
	fullRtmpUrl: string;
}

export async function getAdminRadioConnectInfo(stationId: string): Promise<RadioConnectInfo> {
	const { data } = await api.get<RadioConnectInfo>(`/admin/radio/stations/${encodeURIComponent(stationId)}/connect-info`);
	return data;
}

export async function regenerateAdminRadioStreamKey(): Promise<{ streamKey: string }> {
	const { data } = await api.post<{ streamKey: string }>("/admin/radio/stream-key/regenerate");
	return data;
}

export interface AdminDjSession {
	ingestWsUrl: string;
	stationId: string;
	stationName: string;
	audioBitrateKbps: number;
}

export async function createAdminDjSession(stationId: string): Promise<AdminDjSession> {
	const { data } = await api.post<AdminDjSession>(`/admin/radio/stations/${encodeURIComponent(stationId)}/dj-session`);
	return data;
}

export async function pushAdminManualNowPlaying(
	stationId: string,
	payload: { id?: string; title: string; artist?: string | null; album?: string | null; durationSeconds?: number | null; hasCover?: boolean } | null,
): Promise<void> {
	await api.post(`/admin/radio/stations/${encodeURIComponent(stationId)}/now-playing`, payload ?? {});
}

export interface AdminDjCrate {
	id: string;
	name: string;
	trackCount?: number;
}

export interface AdminDjTrack {
	id: string;
	title: string;
	artist: string;
	album: string;
	genre: string;
	durationSeconds: number;
	bpm: number | null;
	musicalKey: string | null;
	coverUrl: string | null;
}

export async function listAdminDjCrates(stationId?: string): Promise<AdminDjCrate[]> {
	const { data } = await api.get<{ crates: AdminDjCrate[] }>("/admin/radio/dj/crates", {
		params: stationId ? { stationId } : {},
	});
	return data.crates;
}

export interface FlixerDjConfig {
	enabled: boolean;
	allowNonAdmins: boolean;
	canUseDj: boolean;
	canBroadcast: boolean;
	isAdmin: boolean;
	settings: {
		allowMicrophone: boolean;
		allowMidi: boolean;
		allowSampler: boolean;
		allowDemoSynth: boolean;
		defaultViewMode: "pro" | "vinyl";
		defaultCrossfaderCurve: "equal-power" | "linear" | "cut";
		defaultQuantize: boolean;
		defaultKeyLock: boolean;
		broadcastBitrateKbps: number;
	};
}

export async function getDjConfig(): Promise<FlixerDjConfig> {
	const { data } = await api.get<FlixerDjConfig>("/dj/config");
	return data;
}

export async function listDjCrates(opts?: { stationId?: string; crate?: string }): Promise<AdminDjCrate[]> {
	const { data } = await api.get<{ crates: AdminDjCrate[] }>("/dj/crates", {
		params: opts ?? {},
	});
	return data.crates;
}

export async function listDjTracks(opts: {
	crateId?: string;
	search?: string;
	limit?: number;
	offset?: number;
}): Promise<{ tracks: AdminDjTrack[]; total: number }> {
	const { data } = await api.get<{ tracks: AdminDjTrack[]; total: number }>("/dj/tracks", { params: opts });
	return data;
}

export async function listAdminDjTracks(params: {
	crateId?: string;
	search?: string;
	limit?: number;
	offset?: number;
}): Promise<{ tracks: AdminDjTrack[]; total: number }> {
	const { data } = await api.get<{ tracks: AdminDjTrack[]; total: number }>("/admin/radio/dj/tracks", { params });
	return data;
}
