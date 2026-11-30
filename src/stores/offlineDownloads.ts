import { defineStore } from "pinia";
import { computed, ref } from "vue";
import axios from "axios";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import {
	buildAudioBitrateUrl,
	buildStreamUrl,
	detectCompatProfile,
	fetchHomeImage,
	getItemDownloadInfo,
	getStreamInfo,
	getSubtitleText,
	getSubtitleTracks,
	getTrackLyrics,
	saveWatchProgress,
	type PlayerChapter,
	type PlayerSegment,
	type StreamInfo,
} from "../api";

export type OfflineMediaType = "movie" | "episode" | "video" | "track";
export type DownloadQuality = "original" | 1080 | 720 | 480 | "audio";

export interface OfflineSubtitleTrack {
	id: string;
	language: string;
	label?: string;
	vtt: string;
}

export interface OfflineItemInput {
	id: string;
	type: OfflineMediaType;
	title: string;
	subtitle?: string | null;
	parentId?: string | null;
	seriesId?: string | null;
	seriesTitle?: string | null;
	albumId?: string | null;
	albumTitle?: string | null;
	seasonNumber?: number | null;
	episodeNumber?: number | null;
	year?: number | null;
	art?: { itemId: string; index: number; version?: string } | null;
}

export interface OfflineItemRecord extends OfflineItemInput {
	quality: DownloadQuality;
	mimeType: string;
	sizeBytes: number;
	durationSeconds: number;
	cachedAt: number;
	chapters: PlayerChapter[];
	segments: PlayerSegment[];
	subtitles: OfflineSubtitleTrack[];
	lyrics: string | null;
	resumeSeconds: number;
	nativeFilePath?: string;
}

export interface DownloadTaskState {
	id: string;
	item: OfflineItemInput;
	quality: DownloadQuality;
	status: "queued" | "downloading" | "failed";
	progress: number;
	bytesLoaded: number;
	error?: string;
}

interface StoredContentBlob {
	id: string;
	buffer: ArrayBuffer;
	mimeType: string;
}

interface PersistedPendingTask {
	id: string;
	item: OfflineItemInput;
	quality: DownloadQuality;
	bytesLoaded: number;
	totalBytes: number;
	addedAt: number;
}

interface StoredChunk {
	key: string;
	id: string;
	index: number;
	data: Uint8Array;
}

const DB_NAME = "flixer-offline-content";
const DB_VERSION = 3;
const META_STORE = "items";
const BLOB_STORE = "blobs";
const PENDING_STORE = "pendingTasks";
const CHUNK_STORE = "chunks";
const MAX_CONCURRENT = 2;

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, DB_VERSION);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE, { keyPath: "id" });
			if (!db.objectStoreNames.contains(BLOB_STORE)) db.createObjectStore(BLOB_STORE, { keyPath: "id" });
			if (!db.objectStoreNames.contains(PENDING_STORE)) db.createObjectStore(PENDING_STORE, { keyPath: "id" });
			if (!db.objectStoreNames.contains(CHUNK_STORE)) {
				const chunkStore = db.createObjectStore(CHUNK_STORE, { keyPath: "key" });
				chunkStore.createIndex("byId", "id", { unique: false });
			}
		};
		req.onsuccess = () => {
			const db = req.result;
			db.onversionchange = () => db.close();
			resolve(db);
		};
		req.onerror = () => reject(req.error ?? new Error("Could not open offline content DB"));
	});
}

async function savePendingTask(item: OfflineItemInput, quality: DownloadQuality, bytesLoaded = 0, totalBytes = 0): Promise<void> {
	if (typeof indexedDB === "undefined") return;
	try {
		const db = await openDb();
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(PENDING_STORE, "readwrite");
			const entry: PersistedPendingTask = { id: item.id, item, quality, bytesLoaded, totalBytes, addedAt: Date.now() };
			tx.objectStore(PENDING_STORE).put(entry);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
	} catch {
		// Ignore storage errors for pending metadata.
	}
}

async function saveChunk(id: string, index: number, data: Uint8Array): Promise<void> {
	if (typeof indexedDB === "undefined") return;
	const db = await openDb();
	await new Promise<void>((resolve, reject) => {
		const tx = db.transaction(CHUNK_STORE, "readwrite");
		const entry: StoredChunk = { key: `${id}:${String(index).padStart(8, "0")}`, id, index, data };
		tx.objectStore(CHUNK_STORE).put(entry);
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
}

async function loadChunks(id: string): Promise<StoredChunk[]> {
	if (typeof indexedDB === "undefined") return [];
	const db = await openDb();
	return new Promise<StoredChunk[]>((resolve, reject) => {
		const tx = db.transaction(CHUNK_STORE, "readonly");
		const req = tx.objectStore(CHUNK_STORE).index("byId").getAll(id);
		req.onsuccess = () => resolve(((req.result as StoredChunk[]) ?? []).sort((a, b) => a.index - b.index));
		req.onerror = () => reject(req.error);
	});
}

async function clearChunks(id: string): Promise<void> {
	if (typeof indexedDB === "undefined") return;
	const db = await openDb();
	const existing = await loadChunks(id).catch(() => []);
	if (existing.length === 0) return;
	await new Promise<void>((resolve, reject) => {
		const tx = db.transaction(CHUNK_STORE, "readwrite");
		const store = tx.objectStore(CHUNK_STORE);
		for (const chunk of existing) store.delete(chunk.key);
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
}

async function deletePendingTask(id: string): Promise<void> {
	if (typeof indexedDB === "undefined") return;
	try {
		await clearChunks(id);
		const db = await openDb();
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(PENDING_STORE, "readwrite");
			tx.objectStore(PENDING_STORE).delete(id);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
	} catch {
		// Ignore storage errors.
	}
}

async function readContentBlob(id: string): Promise<Blob | null> {
	if (typeof indexedDB === "undefined") return null;
	const db = await openDb();
	const entry = await new Promise<StoredContentBlob | undefined>((resolve, reject) => {
		const tx = db.transaction(BLOB_STORE, "readonly");
		const req = tx.objectStore(BLOB_STORE).get(id);
		req.onsuccess = () => resolve(req.result as StoredContentBlob | undefined);
		req.onerror = () => reject(req.error);
	});
	if (!entry) return null;
	return new Blob([entry.buffer], { type: entry.mimeType || "video/mp4" });
}

function toPlainInput(item: OfflineItemInput): OfflineItemInput {
	return {
		id: item.id,
		type: item.type,
		title: item.title,
		subtitle: item.subtitle ?? null,
		parentId: item.parentId ?? null,
		seriesId: item.seriesId ?? null,
		seriesTitle: item.seriesTitle ?? null,
		albumId: item.albumId ?? null,
		albumTitle: item.albumTitle ?? null,
		seasonNumber: item.seasonNumber ?? null,
		episodeNumber: item.episodeNumber ?? null,
		year: item.year ?? null,
		art: item.art ? { itemId: item.art.itemId, index: item.art.index, version: item.art.version } : null,
	};
}

function blobToBase64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result !== "string") return reject(new Error("Invalid blob encoding"));
			resolve(reader.result.slice(reader.result.indexOf(",") + 1));
		};
		reader.onerror = () => reject(reader.error ?? new Error("Could not read blob"));
		reader.readAsDataURL(blob);
	});
}

/** Shared offline media downloads queue, IndexedDB cache, and resume state. */
export const useOfflineDownloadsStore = defineStore("offlineDownloads", () => {
	const records = ref<Map<string, OfflineItemRecord>>(new Map());
	const tasks = ref<Map<string, DownloadTaskState>>(new Map());
	const pendingQueue: { item: OfflineItemInput; quality: DownloadQuality }[] = [];
	const controllers = new Map<string, AbortController>();
	let activeCount = 0;
	let initialized = false;
	let initPromise: Promise<void> | null = null;

	function setTask(state: DownloadTaskState) {
		const next = new Map(tasks.value);
		next.set(state.id, state);
		tasks.value = next;
	}

	function removeTask(id: string) {
		const next = new Map(tasks.value);
		next.delete(id);
		tasks.value = next;
	}

	async function saveOfflineRecord(record: OfflineItemRecord, buffer?: ArrayBuffer): Promise<void> {
		if (typeof indexedDB === "undefined") return;
		const db = await openDb();
		await new Promise<void>((resolve, reject) => {
			const stores = buffer ? [META_STORE, BLOB_STORE] : [META_STORE];
			const tx = db.transaction(stores, "readwrite");
			tx.objectStore(META_STORE).put(record);
			if (buffer) {
				const entry: StoredContentBlob = { id: record.id, buffer, mimeType: record.mimeType };
				tx.objectStore(BLOB_STORE).put(entry);
			}
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error ?? new Error("Failed to save offline content"));
		});
		const next = new Map(records.value);
		next.set(record.id, record);
		records.value = next;
	}

	async function deleteOfflineRecord(id: string): Promise<void> {
		if (typeof indexedDB === "undefined") return;
		const db = await openDb();
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction([META_STORE, BLOB_STORE], "readwrite");
			tx.objectStore(META_STORE).delete(id);
			tx.objectStore(BLOB_STORE).delete(id);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
		const next = new Map(records.value);
		next.delete(id);
		records.value = next;
	}

	async function downloadWithResume(
		id: string,
		item: OfflineItemInput,
		quality: DownloadQuality,
		downloadUrl: string,
		fallbackMime: string,
		signal: AbortSignal,
	): Promise<Blob> {
		const existingChunks = await loadChunks(id).catch(() => []);
		let resumeOffset = existingChunks.reduce((sum, c) => sum + c.data.byteLength, 0);
		let chunkIndex = existingChunks.length > 0 ? existingChunks[existingChunks.length - 1].index + 1 : 0;

		if (typeof fetch !== "undefined") {
			const res = await fetch(downloadUrl, {
				signal,
				headers: resumeOffset > 0 ? { Range: `bytes=${resumeOffset}-` } : undefined,
			});
			if (res.ok && res.body) {
				let skipRemaining = 0;
				if (res.status !== 206 && resumeOffset > 0) {
					if (quality === "original" || item.type === "track") {
						skipRemaining = resumeOffset;
					} else {
						await clearChunks(id);
						resumeOffset = 0;
						chunkIndex = 0;
					}
				}
				const contentLength = Number(res.headers.get("Content-Length") ?? 0);
				const totalBytes = res.status === 206 ? resumeOffset + contentLength : contentLength;
				let bytesLoaded = resumeOffset;
				const reader = res.body.getReader();

				let pendingParts: Uint8Array[] = [];
				let pendingLen = 0;
				const FLUSH_BYTES = 256 * 1024;

				const flush = async () => {
					if (pendingLen === 0) return;
					const combined = new Uint8Array(pendingLen);
					let pos = 0;
					for (const part of pendingParts) {
						combined.set(part, pos);
						pos += part.byteLength;
					}
					pendingParts = [];
					pendingLen = 0;
					await saveChunk(id, chunkIndex++, combined);
					void savePendingTask(item, quality, bytesLoaded, totalBytes);
				};

				while (true) {
					const { done, value } = await reader.read();
					if (done) break;
					if (value && value.byteLength > 0) {
						let chunkData = value;
						if (skipRemaining > 0) {
							if (chunkData.byteLength <= skipRemaining) {
								skipRemaining -= chunkData.byteLength;
								continue;
							}
							chunkData = chunkData.subarray(skipRemaining);
							skipRemaining = 0;
						}
						bytesLoaded += chunkData.byteLength;
						pendingParts.push(chunkData);
						pendingLen += chunkData.byteLength;
						const progress = totalBytes > 0 ? Math.min(99, Math.round((bytesLoaded / totalBytes) * 100)) : -1;
						setTask({ id, item, quality, status: "downloading", progress, bytesLoaded });
						if (pendingLen >= FLUSH_BYTES) await flush();
					}
				}
				await flush();

				const allChunks = await loadChunks(id);
				const mime = res.headers.get("Content-Type") || fallbackMime;
				return new Blob(
					allChunks.map((c) => new Uint8Array(c.data).buffer),
					{ type: mime },
				);
			}
		}

		const response = await axios.get<Blob>(downloadUrl, {
			responseType: "blob",
			signal,
			timeout: 0,
			onDownloadProgress: (evt) => {
				const progress = evt.total && evt.total > 0 ? Math.round((evt.loaded / evt.total) * 100) : -1;
				setTask({ id, item, quality, status: "downloading", progress, bytesLoaded: evt.loaded });
			},
		});
		return response.data;
	}

	async function runTask(item: OfflineItemInput, quality: DownloadQuality) {
		const controller = new AbortController();
		controllers.set(item.id, controller);
		const existingTask = tasks.value.get(item.id);
		setTask({ id: item.id, item, quality, status: "downloading", progress: existingTask?.progress ?? -1, bytesLoaded: existingTask?.bytesLoaded ?? 0 });

		try {
			const playback = await getItemDownloadInfo(item.id);
			const streamUrl = playback.mediaSource.streamUrl;
			const info = await getStreamInfo(streamUrl).catch(() => null);

			let downloadUrl = streamUrl;
			if (item.type === "track") {
				if (info && info.directAllowed === false) downloadUrl = buildAudioBitrateUrl(streamUrl, 320);
			} else {
				const compat = detectCompatProfile();
				const requestedHeight = typeof quality === "number" ? quality : undefined;
				if (requestedHeight || (info && info.playMethod !== "DirectPlay")) {
					downloadUrl = buildStreamUrl(streamUrl, { height: requestedHeight, compat });
				}
			}

			const fallbackMime = info?.mimeType || (item.type === "track" ? "audio/mpeg" : "video/mp4");
			const blob = await downloadWithResume(item.id, item, quality, downloadUrl, fallbackMime, controller.signal);
			const mimeType = blob.type || fallbackMime;

			let subtitles: OfflineSubtitleTrack[] = [];
			let lyrics: string | null = null;
			if (item.type === "track") {
				lyrics = await getTrackLyrics(streamUrl).catch(() => null);
			} else {
				const tracks = await getSubtitleTracks(streamUrl).catch(() => []);
				const fetched: (OfflineSubtitleTrack | null)[] = await Promise.all(
					tracks.slice(0, 8).map(async (sub): Promise<OfflineSubtitleTrack | null> => {
						const vtt = await getSubtitleText(streamUrl, sub.id).catch(() => null);
						return vtt ? { id: sub.id, language: sub.language, label: sub.label, vtt } : null;
					}),
				);
				subtitles = fetched.filter((s): s is OfflineSubtitleTrack => s !== null);
			}

			if (item.art) {
				void fetchHomeImage(item.art.itemId, item.art.index, 512, item.art.version).catch(() => undefined);
			}

			let nativeFilePath: string | undefined;
			let buffer: ArrayBuffer | undefined;
			if (Capacitor.isNativePlatform()) {
				const ext = item.type === "track" ? "audio" : "mp4";
				const path = `offline-media/${encodeURIComponent(item.id)}.${ext}`;
				await Filesystem.writeFile({ path, data: await blobToBase64(blob), directory: Directory.Data, recursive: true });
				const { uri } = await Filesystem.getUri({ path, directory: Directory.Data });
				nativeFilePath = uri;
			} else {
				buffer = await blob.arrayBuffer();
			}

			const plain = toPlainInput(item);
			const playbackMeta = playback as { chapters?: PlayerChapter[]; segments?: PlayerSegment[] };
			await saveOfflineRecord(
				{
					...plain,
					quality,
					mimeType,
					sizeBytes: blob.size,
					durationSeconds: info?.source.durationSeconds ?? 0,
					cachedAt: Date.now(),
					chapters: playbackMeta.chapters ?? [],
					segments: playbackMeta.segments ?? [],
					subtitles,
					lyrics,
					resumeSeconds: 0,
					nativeFilePath,
				},
				buffer,
			);
			await deletePendingTask(item.id);
			removeTask(item.id);
		} catch (cause) {
			const isAbort = axios.isCancel(cause) || (cause instanceof DOMException && cause.name === "AbortError");
			if (isAbort) {
				removeTask(item.id);
			} else {
				setTask({
					id: item.id,
					item,
					quality,
					status: "failed",
					progress: 0,
					bytesLoaded: 0,
					error: cause instanceof Error ? cause.message : "Download failed",
				});
			}
		} finally {
			controllers.delete(item.id);
		}
	}

	function pumpQueue() {
		if (typeof navigator !== "undefined" && navigator.onLine === false) return;
		while (activeCount < MAX_CONCURRENT && pendingQueue.length > 0) {
			const next = pendingQueue.shift()!;
			activeCount++;
			void runTask(next.item, next.quality).finally(() => {
				activeCount--;
				pumpQueue();
			});
		}
	}

	async function loadAll(): Promise<void> {
		if (typeof indexedDB === "undefined") return;
		try {
			const db = await openDb();
			const [list, pending] = await Promise.all([
				new Promise<OfflineItemRecord[]>((resolve, reject) => {
					const tx = db.transaction(META_STORE, "readonly");
					const req = tx.objectStore(META_STORE).getAll();
					req.onsuccess = () => resolve((req.result as OfflineItemRecord[]) ?? []);
					req.onerror = () => reject(req.error);
				}),
				new Promise<PersistedPendingTask[]>((resolve, reject) => {
					const tx = db.transaction(PENDING_STORE, "readonly");
					const req = tx.objectStore(PENDING_STORE).getAll();
					req.onsuccess = () => resolve((req.result as PersistedPendingTask[]) ?? []);
					req.onerror = () => reject(req.error);
				}),
			]);
			const next = new Map<string, OfflineItemRecord>();
			for (const entry of list) next.set(entry.id, entry);
			records.value = next;

			for (const entry of pending.sort((a, b) => a.addedAt - b.addedAt)) {
				if (!next.has(entry.id) && !tasks.value.has(entry.id)) {
					const loaded = entry.bytesLoaded ?? 0;
					const total = entry.totalBytes ?? 0;
					const progress = total > 0 ? Math.round((loaded / total) * 100) : loaded > 0 ? -1 : 0;
					setTask({ id: entry.id, item: entry.item, quality: entry.quality, status: "queued", progress, bytesLoaded: loaded });
					pendingQueue.push({ item: entry.item, quality: entry.quality });
				}
			}
			if (pendingQueue.length > 0 && (typeof navigator === "undefined" || navigator.onLine !== false)) {
				pumpQueue();
			}
		} catch {
			// IndexedDB unavailable in restricted contexts.
		}
	}

	function ensureInit(): Promise<void> {
		if (initialized) return Promise.resolve();
		if (!initPromise) {
			initPromise = loadAll().finally(() => {
				initialized = true;
			});
		}
		return initPromise;
	}

	if (typeof window !== "undefined") {
		window.addEventListener("online", () => pumpQueue());
	}

	const offlineItems = computed(() => [...records.value.values()].sort((a, b) => b.cachedAt - a.cachedAt));
	const activeTasks = computed(() => [...tasks.value.values()]);
	const totalBytes = computed(() => offlineItems.value.reduce((sum, item) => sum + item.sizeBytes, 0));

	function isDownloaded(id: string): boolean {
		return records.value.has(id);
	}

	function taskFor(id: string): DownloadTaskState | null {
		return tasks.value.get(id) ?? null;
	}

	function enqueueDownload(item: OfflineItemInput, quality: DownloadQuality = item.type === "track" ? "audio" : 720) {
		void ensureInit();
		if (records.value.has(item.id) || tasks.value.has(item.id)) return;
		const plain = toPlainInput(item);
		setTask({ id: plain.id, item: plain, quality, status: "queued", progress: 0, bytesLoaded: 0 });
		pendingQueue.push({ item: plain, quality });
		void savePendingTask(plain, quality);
		pumpQueue();
	}

	function enqueueBatch(items: OfflineItemInput[], quality: DownloadQuality) {
		for (const item of items) enqueueDownload(item, quality);
	}

	function cancelDownload(id: string) {
		const idx = pendingQueue.findIndex((entry) => entry.item.id === id);
		if (idx >= 0) pendingQueue.splice(idx, 1);
		controllers.get(id)?.abort();
		void deletePendingTask(id);
		removeTask(id);
	}

	async function removeOfflineItem(id: string): Promise<void> {
		await ensureInit();
		const existing = records.value.get(id);
		if (existing?.nativeFilePath && Capacitor.isNativePlatform()) {
			const ext = existing.type === "track" ? "audio" : "mp4";
			await Filesystem.deleteFile({ path: `offline-media/${encodeURIComponent(id)}.${ext}`, directory: Directory.Data }).catch(() => undefined);
		}
		await deleteOfflineRecord(id);
	}

	async function clearAllOffline(): Promise<void> {
		await ensureInit();
		for (const id of [...records.value.keys()]) {
			await removeOfflineItem(id);
		}
	}

	async function getOfflinePlaybackSource(id: string): Promise<{
		url: string;
		record: OfflineItemRecord;
		info: StreamInfo;
		revoke?: () => void;
	} | null> {
		await ensureInit();
		const record = records.value.get(id);
		if (!record) return null;

		const syntheticInfo: StreamInfo = {
			playMethod: "DirectPlay",
			source: { videoCodec: "h264", audioCodec: "aac", width: 0, height: 0, durationSeconds: record.durationSeconds },
			availableHeights: [],
			mimeType: record.mimeType,
			directAllowed: true,
		};

		if (record.nativeFilePath && Capacitor.isNativePlatform()) {
			return { url: Capacitor.convertFileSrc(record.nativeFilePath), record, info: syntheticInfo };
		}
		const blob = await readContentBlob(id).catch(() => null);
		if (!blob) return null;
		const objectUrl = URL.createObjectURL(blob);
		return { url: objectUrl, record, info: syntheticInfo, revoke: () => URL.revokeObjectURL(objectUrl) };
	}

	async function updateOfflineResume(id: string, positionSeconds: number): Promise<void> {
		const existing = records.value.get(id);
		if (existing) {
			await saveOfflineRecord({ ...existing, resumeSeconds: positionSeconds });
		}
		if (typeof navigator === "undefined" || navigator.onLine) {
			void saveWatchProgress(id, positionSeconds, existing?.durationSeconds ?? 0).catch(() => undefined);
		}
	}

	return {
		offlineItems,
		activeTasks,
		totalBytes,
		ensureInit,
		isDownloaded,
		taskFor,
		enqueueDownload,
		enqueueBatch,
		cancelDownload,
		removeOfflineItem,
		clearAllOffline,
		getOfflinePlaybackSource,
		updateOfflineResume,
	};
});
