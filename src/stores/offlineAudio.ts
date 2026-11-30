import { defineStore } from "pinia";
import { computed, ref } from "vue";
import axios from "axios";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { buildAudioBitrateUrl, fetchHomeImage, getItemPlaybackInfo, getStreamInfo, getTrackLyrics } from "../api";
import type { QueueTrack } from "../composables/useAudioPlayer";

const OFFLINE_DB_NAME = "flixer-offline-music";
const OFFLINE_DB_VERSION = 2;
const OFFLINE_META_STORE = "tracks";
const OFFLINE_BLOB_STORE = "audioBlobs";

export interface OfflineTrackRecord {
	id: string;
	track: QueueTrack;
	lyrics: string | null;
	mimeType: string;
	sizeBytes: number;
	cachedAt: number;
	nativeFilePath?: string;
}

interface StoredAudioBlob {
	id: string;
	buffer: ArrayBuffer;
	mimeType: string;
}

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains(OFFLINE_META_STORE)) {
				db.createObjectStore(OFFLINE_META_STORE, { keyPath: "id" });
			}
			if (!db.objectStoreNames.contains(OFFLINE_BLOB_STORE)) {
				db.createObjectStore(OFFLINE_BLOB_STORE, { keyPath: "id" });
			}
		};
		req.onsuccess = () => {
			const db = req.result;
			db.onversionchange = () => db.close();
			resolve(db);
		};
		req.onerror = () => reject(req.error ?? new Error("Could not open offline music DB"));
	});
}

async function readAudioBlob(id: string): Promise<Blob | null> {
	if (typeof indexedDB === "undefined") return null;
	const db = await openDb();
	const entry = await new Promise<StoredAudioBlob | undefined>((resolve, reject) => {
		const tx = db.transaction(OFFLINE_BLOB_STORE, "readonly");
		const req = tx.objectStore(OFFLINE_BLOB_STORE).get(id);
		req.onsuccess = () => resolve(req.result as StoredAudioBlob | undefined);
		req.onerror = () => reject(req.error);
	});
	if (!entry) return null;
	return new Blob([entry.buffer], { type: entry.mimeType || "audio/mpeg" });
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

/** Shared offline music cache and download progress state. */
export const useOfflineAudioStore = defineStore("offlineAudio", () => {
	const offlineRecords = ref<Map<string, OfflineTrackRecord>>(new Map());
	const activeDownloads = ref<Map<string, number>>(new Map());
	let initialized = false;
	let initPromise: Promise<void> | null = null;

	async function loadAllRecords(): Promise<void> {
		if (typeof indexedDB === "undefined") return;
		try {
			const db = await openDb();
			const records = await new Promise<OfflineTrackRecord[]>((resolve, reject) => {
				const tx = db.transaction(OFFLINE_META_STORE, "readonly");
				const req = tx.objectStore(OFFLINE_META_STORE).getAll();
				req.onsuccess = () => resolve((req.result as OfflineTrackRecord[]) ?? []);
				req.onerror = () => reject(req.error);
			});
			const next = new Map<string, OfflineTrackRecord>();
			for (const record of records) next.set(record.id, record);
			offlineRecords.value = next;
		} catch {
			// IndexedDB unavailable in restricted contexts.
		}
	}

	async function saveRecord(record: OfflineTrackRecord, audioBuffer?: ArrayBuffer): Promise<void> {
		if (typeof indexedDB === "undefined") return;
		const db = await openDb();
		await new Promise<void>((resolve, reject) => {
			const stores = audioBuffer ? [OFFLINE_META_STORE, OFFLINE_BLOB_STORE] : [OFFLINE_META_STORE];
			const tx = db.transaction(stores, "readwrite");
			tx.objectStore(OFFLINE_META_STORE).put(record);
			if (audioBuffer) {
				const blobEntry: StoredAudioBlob = { id: record.id, buffer: audioBuffer, mimeType: record.mimeType };
				tx.objectStore(OFFLINE_BLOB_STORE).put(blobEntry);
			}
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error ?? new Error("Failed to save offline track"));
		});
		const next = new Map(offlineRecords.value);
		next.set(record.id, record);
		offlineRecords.value = next;
	}

	async function deleteRecord(id: string): Promise<void> {
		if (typeof indexedDB === "undefined") return;
		const db = await openDb();
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction([OFFLINE_META_STORE, OFFLINE_BLOB_STORE], "readwrite");
			tx.objectStore(OFFLINE_META_STORE).delete(id);
			tx.objectStore(OFFLINE_BLOB_STORE).delete(id);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
		const next = new Map(offlineRecords.value);
		next.delete(id);
		offlineRecords.value = next;
	}

	function ensureInit(): Promise<void> {
		if (initialized) return Promise.resolve();
		if (!initPromise) {
			initPromise = loadAllRecords().finally(() => {
				initialized = true;
			});
		}
		return initPromise;
	}

	const offlineTracks = computed(() => [...offlineRecords.value.values()].sort((a, b) => b.cachedAt - a.cachedAt));
	const totalOfflineBytes = computed(() => offlineTracks.value.reduce((sum, item) => sum + item.sizeBytes, 0));

	function isOffline(trackId: string): boolean {
		return offlineRecords.value.has(trackId);
	}

	function downloadProgress(trackId: string): number | null {
		return activeDownloads.value.get(trackId) ?? null;
	}

	async function downloadTrack(track: QueueTrack): Promise<void> {
		await ensureInit();
		if (activeDownloads.value.has(track.id)) return;
		const nextDl = new Map(activeDownloads.value);
		nextDl.set(track.id, 0);
		activeDownloads.value = nextDl;

		try {
			const playback = await getItemPlaybackInfo(track.id);
			const streamUrl = playback.mediaSource.streamUrl;
			const info = await getStreamInfo(streamUrl).catch(() => null);
			const downloadUrl = info && info.directAllowed === false ? buildAudioBitrateUrl(streamUrl, 320) : streamUrl;

			const response = await axios.get<Blob>(downloadUrl, {
				responseType: "blob",
				timeout: 120_000,
				onDownloadProgress: (evt) => {
					if (evt.total && evt.total > 0) {
						const map = new Map(activeDownloads.value);
						map.set(track.id, Math.round((evt.loaded / evt.total) * 100));
						activeDownloads.value = map;
					}
				},
			});
			const blob = response.data;
			const mimeType = blob.type || info?.mimeType || "audio/mpeg";
			const lyricsText = await getTrackLyrics(streamUrl).catch(() => null);

			let nativeFilePath: string | undefined;
			let buffer: ArrayBuffer | undefined;
			if (Capacitor.isNativePlatform()) {
				const path = `offline-music/${encodeURIComponent(track.id)}.bin`;
				await Filesystem.writeFile({ path, data: await blobToBase64(blob), directory: Directory.Data, recursive: true });
				const { uri } = await Filesystem.getUri({ path, directory: Directory.Data });
				nativeFilePath = uri;
			} else {
				buffer = await blob.arrayBuffer();
			}

			if (track.art) {
				void fetchHomeImage(track.art.itemId, track.art.index, 512, track.art.version).catch(() => undefined);
			}

			const plainTrack: QueueTrack = {
				id: track.id,
				title: track.title,
				artist: track.artist,
				artistId: track.artistId,
				album: track.album,
				albumId: track.albumId,
				durationSeconds: track.durationSeconds ?? null,
				art: track.art ? { itemId: track.art.itemId, index: track.art.index, version: track.art.version } : null,
				sourceContext: track.sourceContext ?? null,
			};

			await saveRecord(
				{
					id: track.id,
					track: plainTrack,
					lyrics: lyricsText || null,
					mimeType,
					sizeBytes: blob.size,
					cachedAt: Date.now(),
					nativeFilePath,
				},
				buffer,
			);
		} finally {
			const doneDl = new Map(activeDownloads.value);
			doneDl.delete(track.id);
			activeDownloads.value = doneDl;
		}
	}

	async function removeOfflineTrack(trackId: string): Promise<void> {
		await ensureInit();
		const existing = offlineRecords.value.get(trackId);
		if (existing?.nativeFilePath && Capacitor.isNativePlatform()) {
			const path = `offline-music/${encodeURIComponent(trackId)}.bin`;
			await Filesystem.deleteFile({ path, directory: Directory.Data }).catch(() => undefined);
		}
		await deleteRecord(trackId);
	}

	async function getOfflineAudioSource(trackId: string): Promise<{ url: string; lyrics: string | null; revoke?: () => void } | null> {
		await ensureInit();
		const record = offlineRecords.value.get(trackId);
		if (!record) return null;

		if (record.nativeFilePath && Capacitor.isNativePlatform()) {
			return { url: Capacitor.convertFileSrc(record.nativeFilePath), lyrics: record.lyrics };
		}
		const blob = await readAudioBlob(trackId).catch(() => null);
		if (blob) {
			const objectUrl = URL.createObjectURL(blob);
			return { url: objectUrl, lyrics: record.lyrics, revoke: () => URL.revokeObjectURL(objectUrl) };
		}
		return null;
	}

	return {
		offlineTracks,
		totalOfflineBytes,
		ensureInit,
		isOffline,
		downloadProgress,
		downloadTrack,
		removeOfflineTrack,
		getOfflineAudioSource,
	};
});
