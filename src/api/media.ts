/** Media-library browsing, item metadata, artwork, and network-share operations. */
import { api, apiRequest } from "./client";
import { isNativeApp, resolveServerResourceUrl } from "../platform/serverConnection";
import { fetchNativeImage } from "../composables/nativeImageCache";
import type { FlixerApiRouteBody, FlixerApiRouteData, FlixerApiRouteQuery } from "flixer-api-client";
import type { BrowseKind as ApiBrowseKind, BrowseSort as ApiBrowseSort, ContinueCard as ApiContinueCard, HomeCard as ApiHomeCard, HomeContent as ApiHomeContent, HomeFeatured as ApiHomeFeatured, HomeLibrary as ApiHomeLibrary, IndexerProviderSetting as ApiIndexerProviderSetting, ItemDetail as ApiItemDetail, MediaBrowseResult, MediaImageType, MediaItemChanges as ApiMediaItemChanges, MediaItemDetail as ApiMediaItemDetail, MediaItemImage as ApiMediaItemImage, MediaItemPage, MediaItemQuery, MediaItemSummary, MediaItemType as ApiMediaItemType, MediaLibrary as ApiMediaLibrary, MediaLibraryInput as ApiMediaLibraryInput, MediaLibraryType as ApiMediaLibraryType, MediaRoot, NetworkShare as ApiNetworkShare, NetworkShareInput as ApiNetworkShareInput, PersonCredits as ApiPersonCredits, SearchFilters as ApiSearchFilters, SubtitleSearchResult } from "flixer-api-client";
export type BrowseKind = ApiBrowseKind | "books";
export type BrowseSort = ApiBrowseSort | "popular";
export type MediaItemType = ApiMediaItemType | "book" | "audiobook";
export type MediaLibraryType = ApiMediaLibraryType | "books";
export type { IndexerSubtitleSetting, MediaBrowseResult, MediaImageStorage, MediaImageType, MediaItemPage, MediaItemQuery, MediaItemSummary, MediaLibraryFolder, MediaLibraryFolderInput, MediaRoot, SubtitleFile, SubtitleSearchResult } from "flixer-api-client";

export interface PersonExternalCredit {
	id: string;
	shortId?: string | null;
	slug?: string | null;
	title: string;
	kind: string;
	year?: number | null;
	role?: string | null;
	character?: string | null;
	imageUrl?: string | null;
	url: string;
}

export type PersonProfileData = NonNullable<ApiPersonCredits["profile"]> & {
	externalCredits?: PersonExternalCredit[] | null;
	providerIds?: Record<string, string> | null;
};

export type PersonCredits = Omit<ApiPersonCredits, "profile"> & {
	profile: PersonProfileData | null;
};
export type LyricsStatus = "word_synced" | "synced" | "unsynced" | "none";
type UnlockedApiItemDetail = Exclude<ApiItemDetail, { locked: true }>;
export type ItemSummary = Omit<UnlockedApiItemDetail["children"][number], "episodes"> & { lyricsStatus?: LyricsStatus | null };
export type MediaItemImage = ApiMediaItemImage & { blurhash?: string | null; path?: string | null };
export type HomeLibrary = Omit<ApiHomeLibrary, "cover"> & { cover: (NonNullable<ApiHomeLibrary["cover"]> & { blurhash?: string | null }) | null };
export type ContinueCard = ApiContinueCard & { imageBlurhash?: string | null };
export type HomeFeatured = ApiHomeFeatured & { posterBlurhash?: string | null; backdropBlurhash?: string | null };
export type HomeContent = Omit<ApiHomeContent, "libraries" | "featured" | "continueWatching" | "recentMovies" | "recentShows" | "recentAlbums"> & {
	libraries: HomeLibrary[];
	featured: HomeFeatured[];
	continueWatching: ContinueCard[];
	recentMovies: HomeCard[];
	recentShows: HomeCard[];
	recentAlbums: HomeCard[];
	recentBooks?: HomeCard[];
	popularMovies?: HomeCard[];
	popularShows?: HomeCard[];
	popularAlbums?: HomeCard[];
	popularBooks?: HomeCard[];
};
export interface MediaSourceOption {
	kind: "local" | "buddy";
	label: string;
	itemId: string;
	buddyServerId?: string;
	remoteItemId?: string;
}

export type ItemDetail = Omit<UnlockedApiItemDetail, "children" | "type"> & {
	type: MediaItemType;
	locked?: boolean;
	lockReason?: "rating" | "unrated" | "tags";
	hasTheme?: boolean;
	posterBlurhash?: string | null;
	backdropBlurhash?: string | null;
	sources?: MediaSourceOption[];
	lyricsStatus?: LyricsStatus | null;
	audiobookId?: string | null;
	children: Array<ItemSummary & { episodes?: ItemSummary[] }>;
};

export type MediaLibrary = Omit<ApiMediaLibrary, "type"> & { type: MediaLibraryType; ignoreLocalImages?: boolean };
export type MediaLibraryInput = Omit<ApiMediaLibraryInput, "type"> & { type: MediaLibraryType; ignoreLocalImages?: boolean };

export type IndexerProviderSetting = ApiIndexerProviderSetting & { appId?: string };

export type NetworkShareProtocol = "smb" | "nfs" | "webdav" | "s3";
export type NetworkShare = Omit<ApiNetworkShare, "protocol" | "region"> & { protocol: NetworkShareProtocol; region?: string | null };
export type NetworkShareInput = Omit<ApiNetworkShareInput, "protocol" | "region"> & { protocol?: NetworkShareProtocol; region?: string | null };
/** A card as returned for the current viewer; `locked` is set for restricted titles when the server shows them locked. */
export type HomeCard = ApiHomeCard & { logo?: number | null; posterBlurhash?: string | null; backdropBlurhash?: string | null; locked?: boolean; lockReason?: "rating" | "unrated" | "tags"; sources?: MediaSourceOption[] };
export interface ExtendedMediaFilters {
	cast?: string;
	studio?: string;
	runtimeFrom?: number;
	runtimeTo?: number;
	hdr?: string;
	resolution?: number;
	audioLanguage?: string;
}
export type SearchFilters = ApiSearchFilters & ExtendedMediaFilters & { includeChildren?: boolean };

export type HomeRecommendation = FlixerApiRouteData<"get", "/recommendations/home">["items"][number] & { posterBlurhash?: string | null; backdropBlurhash?: string | null };
export type HomeRecommendations = Omit<FlixerApiRouteData<"get", "/recommendations/home">, "items"> & { items: HomeRecommendation[] };
export type HomeMusicRecommendation = HomeRecommendation;
export type HomeMusicRecommendations = { enabled: boolean; items: HomeMusicRecommendation[] };

export type MediaItemChanges = Omit<ApiMediaItemChanges, "providerIds"> & {
	providerIds?: Record<string, string | null>;
	chapters?: Array<{ title: string; startMs: number; endMs: number }>;
	episodeOrder?: "aired" | "dvd" | "absolute";
};

export const MEDIA_ITEM_TYPES: MediaItemType[] = ["movie", "series", "season", "episode", "album", "track", "video"];

export const MEDIA_IMAGE_TYPES = ["poster", "backdrop", "logo", "banner", "thumb", "disc"] as const;

export type MediaItemCategory = "movies" | "tvShows" | "music";

export type MediaMatchConfidence = "unknown" | "high" | "medium" | "low" | "unidentified";
export type MediaItemDetail = ApiMediaItemDetail & { matchConfidence?: MediaMatchConfidence | null; matchEvidence?: string | null };
export type AdminMediaItemSummary = MediaItemSummary & { matchConfidence?: MediaMatchConfidence; matchEvidence?: string };
export type AdminMediaItemPage = Omit<MediaItemPage, "items"> & { items: AdminMediaItemSummary[]; categoryCounts: Record<MediaItemCategory, number> };

export async function listMediaItems(query: Omit<MediaItemQuery, "type"> & { type?: MediaItemType | MediaItemCategory; review?: boolean }): Promise<AdminMediaItemPage> {
	const response = await api.get<AdminMediaItemPage>("/admin/media/items", { params: query });
	return response.data;
}

export async function getMediaItem(id: string): Promise<MediaItemDetail> {
	const response = await api.get<MediaItemDetail>(`/admin/media/items/${encodeURIComponent(id)}`);
	return response.data;
}

export interface MediaMatchConflict {
	id: string;
	title: string;
	path: string;
	providers: string[];
}

export async function getMediaMatchConflicts(id: string): Promise<MediaMatchConflict[]> {
	const response = await api.get<{ items: MediaMatchConflict[] }>(`/admin/media/items/${encodeURIComponent(id)}/match-conflicts`);
	return response.data.items;
}

export async function updateMediaItem(id: string, changes: MediaItemChanges): Promise<MediaItemDetail & { nfoWriteFailed?: boolean }> {
	const response = await api.patch<MediaItemDetail & { nfoWriteFailed?: boolean }>(`/admin/media/items/${encodeURIComponent(id)}`, changes);
	return response.data;
}

export async function refreshMediaItem(id: string, priority = false): Promise<FlixerApiRouteData<"post", "/admin/media/items/{param}/refresh">> {
	const body = { priority };
	const response = await api.post<FlixerApiRouteData<"post", "/admin/media/items/{param}/refresh">>(`/admin/media/items/${encodeURIComponent(id)}/refresh`, body);
	return response.data;
}

export interface FlixerDbPreview {
	id: string;
	shortId: string;
	slug: string;
	kind: string;
	title: string;
	sortTitle: string | null;
	year: number | null;
	overview: string | null;
	genres: string[];
	externalIds: Record<string, string>;
	images: Array<{ kind: string; width: number | null; height: number | null; url: string }>;
	lyricsPreview: string | null;
	lyricsAvailableCount: number;
	lyricsTotalCount: number;
}

export async function lookupMediaItemFlixerDb(
	id: string,
	params: { flixerId?: string; title?: string; year?: number | null } = {},
): Promise<FlixerDbPreview> {
	const response = await api.post<FlixerDbPreview>(`/admin/media/items/${encodeURIComponent(id)}/flixerdb/lookup`, params);
	return response.data;
}

export async function applyMediaItemFlixerDb(
	id: string,
	params: { flixerId?: string; applyMetadata?: boolean; applyIds?: boolean; applyImages?: boolean; applyLyrics?: boolean } = {},
): Promise<MediaItemDetail> {
	const response = await api.post<MediaItemDetail>(`/admin/media/items/${encodeURIComponent(id)}/flixerdb/apply`, params);
	return response.data;
}

export interface AdminTrackLyrics {
	trackId: string;
	title: string;
	artist: string;
	album: string;
	durationMs: number;
	lyrics: string | null;
	status: LyricsStatus;
	canContributeToFlixerDb?: boolean;
}

export async function getAdminTrackLyrics(id: string): Promise<AdminTrackLyrics> {
	const response = await api.get<AdminTrackLyrics>(`/admin/media/items/${encodeURIComponent(id)}/lyrics`);
	return response.data;
}

export interface LyricsAutoSyncWord {
	text: string;
	timeMs: number | null;
	confidence?: number | null;
	alternatives?: string[];
}

export interface LyricsAutoSyncLine {
	text: string;
	timeMs: number | null;
	endMs: number | null;
	words: LyricsAutoSyncWord[];
}

export interface LyricsAutoSyncResult {
	lrc: string;
	mode: "line" | "word";
	usedVocalStem: boolean;
	lines: LyricsAutoSyncLine[];
}

export interface LyricsAutoSyncJob {
	itemId: string;
	status: "idle" | "processing" | "ready" | "failed";
	progress: number;
	stage: string | null;
	error: string | null;
	partialResult?: LyricsAutoSyncResult | null;
	result: LyricsAutoSyncResult | null;
}

export async function autoSyncAdminTrackLyrics(
	id: string,
	params: { lyrics?: string; mode: "line" | "word" },
): Promise<LyricsAutoSyncJob> {
	const response = await api.post<LyricsAutoSyncJob>(
		`/admin/media/items/${encodeURIComponent(id)}/lyrics/auto-sync`,
		params,
		{ timeout: 15_000 },
	);
	return response.data;
}

export async function getAutoSyncAdminTrackLyricsStatus(id: string): Promise<LyricsAutoSyncJob> {
	const response = await api.get<LyricsAutoSyncJob>(
		`/admin/media/items/${encodeURIComponent(id)}/lyrics/auto-sync/status`,
	);
	return response.data;
}

export async function saveAdminTrackLyrics(
	id: string,
	lyrics: string,
	contributeToFlixerDb = false,
): Promise<{ trackId: string; lyrics: string | null; status: LyricsStatus; flixerDbUpdated?: boolean; flixerDbError?: string | null }> {
	const response = await api.put<{ trackId: string; lyrics: string | null; status: LyricsStatus; flixerDbUpdated?: boolean; flixerDbError?: string | null }>(
		`/admin/media/items/${encodeURIComponent(id)}/lyrics`,
		{ lyrics, contributeToFlixerDb },
	);
	return response.data;
}

export async function deleteMediaItem(id: string): Promise<void> {
	await api.delete(`/admin/media/items/${encodeURIComponent(id)}`);
}

/** Images need the admin token, so they are fetched as blobs instead of used as plain img sources. */
export async function fetchMediaImage(id: string, index: number, width?: number, version?: string): Promise<Blob> {
	const params: FlixerApiRouteQuery<"get", "/admin/media/items/{param}/images/{param}"> & { v?: string } = {
		...(width ? { w: width } : {}),
		...(version ? { v: version } : {}),
	};
	const url = `/admin/media/items/${encodeURIComponent(id)}/images/${index}`;
	if (isNativeApp()) return fetchNativeImage(url, { params });
	const response = await api.get<Blob>(url, { params, responseType: "blob" });
	return response.data;
}

export async function addMediaItemImage(id: string, type: MediaImageType, file: File): Promise<MediaItemDetail> {
	const body = new FormData();
	body.append("image", file);
	const params: FlixerApiRouteQuery<"post", "/admin/media/items/{param}/images"> = { type };
	const response = await api.post<MediaItemDetail>(`/admin/media/items/${encodeURIComponent(id)}/images`, body, {
		params,
		headers: { "Content-Type": "multipart/form-data" },
	});
	return response.data;
}

export async function removeMediaItemImage(id: string, index: number): Promise<MediaItemDetail> {
	const response = await api.delete<MediaItemDetail>(`/admin/media/items/${encodeURIComponent(id)}/images/${index}`);
	return response.data;
}

export async function listItemSubtitles(id: string): Promise<FlixerApiRouteData<"get", "/admin/media/items/{param}/subtitles">> {
	const response = await api.get<FlixerApiRouteData<"get", "/admin/media/items/{param}/subtitles">>(`/admin/media/items/${encodeURIComponent(id)}/subtitles`);
	return response.data;
}

export async function searchItemSubtitles(id: string, options: FlixerApiRouteBody<"post", "/admin/media/items/{param}/subtitles/search"> = {}): Promise<SubtitleSearchResult[]> {
	const response = await api.post<FlixerApiRouteData<"post", "/admin/media/items/{param}/subtitles/search">>(`/admin/media/items/${encodeURIComponent(id)}/subtitles/search`, options, { timeout: 70_000 });
	return response.data.results;
}

export async function downloadItemSubtitle(id: string, fileId: number, language: string): Promise<void> {
	const request: FlixerApiRouteBody<"post", "/admin/media/items/{param}/subtitles/download"> = { fileId, language };
	await api.post(`/admin/media/items/${encodeURIComponent(id)}/subtitles/download`, request, { timeout: 70_000 });
}

export async function deleteItemSubtitle(id: string, file: string): Promise<void> {
	const params: FlixerApiRouteQuery<"delete", "/admin/media/items/{param}/subtitles"> = { file };
	await api.delete(`/admin/media/items/${encodeURIComponent(id)}/subtitles`, { params });
}

export async function getHomeContent(): Promise<HomeContent> {
	const response = await api.get<HomeContent>("/media/home");
	return response.data;
}

export type ItemTrailer = { key: string | null; name: string; streamUrl?: string };

export async function getItemTrailer(id: string, options?: { signal?: AbortSignal }): Promise<ItemTrailer | null> {
	const response = await api.get<{ trailer: ItemTrailer | null }>(`/media/items/${encodeURIComponent(id)}/trailer`, {
		timeout: 60_000,
		signal: options?.signal,
	});
	const trailer = response.data.trailer;
	return trailer?.streamUrl ? { ...trailer, streamUrl: resolveServerResourceUrl(trailer.streamUrl) } : trailer;
}

export async function cacheItemTrailer(id: string): Promise<void> {
	await api.post(`/media/items/${encodeURIComponent(id)}/trailer/cache`, undefined, { timeout: 230_000 });
}

export async function removeItemTrailerCache(id: string): Promise<void> {
	await api.delete(`/media/items/${encodeURIComponent(id)}/trailer/cache`);
}

export interface CachedTrailerItem {
	mediaId: string;
	title: string;
	type: "movie" | "series";
	year: number | null;
	tmdbId: string;
	path: string;
	sizeBytes: number;
	updatedAt: string;
}

export interface CachedTrailersResponse {
	enabled: boolean;
	totalBytes: number;
	items: CachedTrailerItem[];
}

export async function listCachedTrailers(): Promise<CachedTrailersResponse> {
	const response = await api.get<CachedTrailersResponse>("/media/trailers/cache");
	return response.data;
}

export async function getHomeRecommendations(signal?: AbortSignal): Promise<HomeRecommendations> {
	const response = await api.get<HomeRecommendations>("/recommendations/home", { timeout: 125_000, signal });
	return response.data;
}

export async function getHomeMusicRecommendations(signal?: AbortSignal): Promise<HomeMusicRecommendations> {
	const response = await apiRequest<HomeMusicRecommendations>({
		method: "GET",
		url: "/recommendations/home/music",
		timeout: 125_000,
		signal,
	});
	return response.data;
}

export async function getWatchProgress(itemId: string): Promise<FlixerApiRouteData<"get", "/media/items/{param}/progress"> & { durationSeconds?: number; locator?: string | null }> {
	const response = await api.get<FlixerApiRouteData<"get", "/media/items/{param}/progress"> & { durationSeconds?: number; locator?: string | null }>(`/media/items/${encodeURIComponent(itemId)}/progress`);
	return response.data;
}

export async function setItemWatched(itemId: string, watched: boolean): Promise<void> {
	const request: FlixerApiRouteBody<"put", "/media/items/{param}/watched"> = { watched };
	await api.put(`/media/items/${encodeURIComponent(itemId)}/watched`, request);
}

export async function saveWatchProgress(itemId: string, positionSeconds: number, durationSeconds: number, locator?: string): Promise<void> {
	const request: FlixerApiRouteBody<"put", "/media/items/{param}/progress"> & { locator?: string } = {
		positionSeconds: Math.floor(positionSeconds),
		durationSeconds: Math.floor(durationSeconds),
		...(locator ? { locator } : {}),
	};
	await api.put(`/media/items/${encodeURIComponent(itemId)}/progress`, request);
}

export async function searchMedia(
	query: string,
	filters: SearchFilters = {},
	signal?: AbortSignal,
	pagination?: { limit?: number; offset?: number },
): Promise<HomeCard[]> {
	const params: FlixerApiRouteQuery<"get", "/media/search"> & { includeChildren?: boolean; limit?: number; offset?: number } = {
		q: query,
		...filters,
		...(pagination?.limit !== undefined ? { limit: pagination.limit } : {}),
		...(pagination?.offset !== undefined ? { offset: pagination.offset } : {}),
	};
	const response = await api.get<HomeCard[]>("/media/search", { params, signal });
	return response.data;
}

export async function getSearchGenres(): Promise<string[]> {
	const response = await api.get<FlixerApiRouteData<"get", "/media/search/genres">>("/media/search/genres");
	return response.data;
}

export async function browseMedia(kind: BrowseKind, sort: BrowseSort, offset: number, signal?: AbortSignal, filters: SearchFilters = {}): Promise<FlixerApiRouteData<"get", "/media/browse/{param}">> {
	const params: FlixerApiRouteQuery<"get", "/media/browse/{param}"> & SearchFilters = { sort, offset, limit: 48, ...filters };
	const response = await api.get<FlixerApiRouteData<"get", "/media/browse/{param}">>(`/media/browse/${kind}`, { params, signal });
	return response.data;
}

export interface BrowseArtist {
	id: string;
	name: string;
	albumCount: number;
	covers: { itemId: string; index: number; version: string }[];
}

export async function browseArtists(sort: BrowseSort, offset: number, signal?: AbortSignal): Promise<{ total: number; items: BrowseArtist[] }> {
	const response = await api.get<{ total: number; items: BrowseArtist[] }>("/media/browse-artists", { params: { sort, offset, limit: 48 }, signal });
	return response.data;
}

export async function fetchPersonImage(id: string, width?: number): Promise<Blob> {
	const params: FlixerApiRouteQuery<"get", "/media/people/{param}/image"> = width ? { w: width } : {};
	const url = `/media/people/${encodeURIComponent(id)}/image`;
	if (isNativeApp()) return fetchNativeImage(url, { params });
	const response = await api.get<Blob>(url, { params, responseType: "blob" });
	return response.data;
}

export async function getPerson(id: string, signal?: AbortSignal): Promise<PersonCredits> {
	const response = await api.get<PersonCredits>(`/media/people/${encodeURIComponent(id)}`, { signal });
	return response.data;
}

export interface PersonProfileUpdatePayload {
	description?: string | null;
	biography?: string | null;
	image?: string | null;
	source?: string | null;
	sourceUrl?: string | null;
	providerIds?: Record<string, string> | null;
}

export async function updatePersonProfile(
	id: string,
	payload: PersonProfileUpdatePayload,
): Promise<{ profile: PersonCredits["profile"]; hasImage: boolean }> {
	const response = await api.put<{ profile: PersonCredits["profile"]; hasImage: boolean }>(`/media/people/${encodeURIComponent(id)}`, payload);
	return response.data;
}

export async function refreshPersonProfile(
	id: string,
): Promise<{ profile: PersonCredits["profile"]; hasImage: boolean }> {
	const response = await api.post<{ profile: PersonCredits["profile"]; hasImage: boolean }>(`/media/people/${encodeURIComponent(id)}/refresh`);
	return response.data;
}

export interface PersonFlixerDbMatch {
	id?: string;
	shortId?: string;
	slug?: string;
	kind?: string;
	title?: string;
	overview?: string | null;
	description?: string | null;
	biography?: string | null;
	posterUrl?: string | null;
	credits?: PersonExternalCredit[];
}

export async function lookupPersonFlixerDb(
	id: string,
	options?: { flixerId?: string; name?: string },
): Promise<PersonFlixerDbMatch> {
	const response = await api.post<PersonFlixerDbMatch>(`/media/people/${encodeURIComponent(id)}/flixerdb/lookup`, options ?? {});
	return response.data;
}

export async function applyPersonFlixerDb(
	id: string,
	options?: { flixerId?: string; name?: string },
): Promise<{ profile: PersonCredits["profile"]; hasImage: boolean }> {
	const response = await api.post<{ profile: PersonCredits["profile"]; hasImage: boolean }>(`/media/people/${encodeURIComponent(id)}/flixerdb/apply`, options ?? {});
	return response.data;
}

export async function uploadPersonImage(
	id: string,
	file: File,
): Promise<{ profile: PersonCredits["profile"]; hasImage: boolean }> {
	const form = new FormData();
	form.append("image", file);
	const response = await api.post<{ profile: PersonCredits["profile"]; hasImage: boolean }>(`/media/people/${encodeURIComponent(id)}/image`, form);
	return response.data;
}

export async function deletePersonImage(
	id: string,
): Promise<{ profile: PersonCredits["profile"]; hasImage: boolean }> {
	const response = await api.delete<{ profile: PersonCredits["profile"]; hasImage: boolean }>(`/media/people/${encodeURIComponent(id)}/image`);
	return response.data;
}

export interface PersonTrack {
	id: string;
	title: string;
	artist: string | null;
	albumId: string | null;
	albumTitle: string | null;
	year: number | null;
	durationSeconds: number | null;
	poster: number | null;
	updatedAt: string;
}

export async function getPersonTracks(id: string, signal?: AbortSignal): Promise<PersonTrack[]> {
	const response = await api.get<PersonTrack[]>(`/media/people/${encodeURIComponent(id)}/tracks`, { signal });
	return response.data;
}

export async function getItemDetail(id: string, signal?: AbortSignal): Promise<ItemDetail> {
	const response = await api.get<ItemDetail>(`/media/items/${encodeURIComponent(id)}`, { signal });
	return response.data;
}

/** Artwork for any signed-in user, fetched as a blob because it needs the Bearer token. */
/** `version` only busts the browser's cache when an item changes; the server ignores it. */
export async function fetchHomeImage(id: string, index: number, width?: number, version?: string): Promise<Blob> {
	const params: FlixerApiRouteQuery<"get", "/media/items/{param}/images/{param}"> & { v?: string } = {
		...(width ? { w: width } : {}),
		...(version ? { v: version } : {}),
	};
	const url = `/media/items/${encodeURIComponent(id)}/images/${index}`;
	if (isNativeApp()) return fetchNativeImage(url, { params });
	const response = await api.get<Blob>(url, { params, responseType: "blob" });
	return response.data;
}

export const INDEXER_PROVIDERS = [
	{ id: "tmdb", keyed: true, optionalKey: false },
	{ id: "tvdb", keyed: true, optionalKey: false },
	{ id: "omdb", keyed: true, optionalKey: false },
	{ id: "fanart", keyed: true, optionalKey: false },
	{ id: "audiodb", keyed: true, optionalKey: false },
	{ id: "discogs", keyed: true, optionalKey: false },
	{ id: "anidb", keyed: true, optionalKey: false },
	{ id: "musicbrainz", keyed: false, optionalKey: false },
	{ id: "anilist", keyed: false, optionalKey: false },
	{ id: "lrclib", keyed: false, optionalKey: true },
	{ id: "unison", keyed: false, optionalKey: false },
	{ id: "theintrodb", keyed: false, optionalKey: true },
	{ id: "introdb", keyed: false, optionalKey: false },
] as const;

export async function listMediaLibraries(): Promise<MediaLibrary[]> {
	const response = await api.get<MediaLibrary[]>("/admin/media-libraries");
	return response.data;
}

export async function listMediaRoots(): Promise<MediaRoot[]> {
	const response = await api.get<MediaRoot[]>("/admin/media-libraries/roots");
	return response.data;
}

export async function browseMediaFolders(rootId: string, path: string): Promise<MediaBrowseResult> {
	const params: FlixerApiRouteQuery<"get", "/admin/media-libraries/browse"> = { rootId, path };
	const response = await api.get<MediaBrowseResult>("/admin/media-libraries/browse", { params });
	return response.data;
}

export async function createMediaLibrary(library: MediaLibraryInput): Promise<MediaLibrary> {
	const response = await api.post<MediaLibrary>("/admin/media-libraries", library);
	return response.data;
}

export async function updateMediaLibrary(id: string, changes: Omit<FlixerApiRouteBody<"patch", "/admin/media-libraries/{param}">, "type"> & { type?: MediaLibraryType }): Promise<MediaLibrary> {
	const response = await api.patch<MediaLibrary>(`/admin/media-libraries/${encodeURIComponent(id)}`, changes);
	return response.data;
}

export async function deleteMediaLibrary(id: string): Promise<void> {
	await api.delete(`/admin/media-libraries/${encodeURIComponent(id)}`);
}

export interface NetworkShareSupport {
	supported: boolean;
	smb?: boolean;
	nfs?: boolean;
	webdav?: boolean;
	s3?: boolean;
	protocols?: NetworkShareProtocol[];
}

export async function getNetworkShareSupport(): Promise<NetworkShareSupport> {
	const response = await api.get<NetworkShareSupport>("/admin/network-shares/support");
	return response.data;
}

export async function listNetworkShares(): Promise<NetworkShare[]> {
	const response = await api.get<NetworkShare[]>("/admin/network-shares");
	return response.data;
}

export async function createNetworkShare(share: NetworkShareInput): Promise<NetworkShare> {
	const response = await api.post<NetworkShare>("/admin/network-shares", share);
	return response.data;
}

export async function updateNetworkShare(id: string, changes: Partial<NetworkShareInput>): Promise<NetworkShare> {
	const response = await api.patch<NetworkShare>(`/admin/network-shares/${encodeURIComponent(id)}`, changes);
	return response.data;
}

export async function reconnectNetworkShare(id: string): Promise<NetworkShare> {
	const response = await api.post<NetworkShare>(`/admin/network-shares/${encodeURIComponent(id)}/reconnect`);
	return response.data;
}

export async function deleteNetworkShare(id: string): Promise<void> {
	await api.delete(`/admin/network-shares/${encodeURIComponent(id)}`);
}
