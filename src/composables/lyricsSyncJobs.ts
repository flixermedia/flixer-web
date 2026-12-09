import { openModal } from "@kolirt/vue-modal";
import { reactive } from "vue";
import { autoSyncAdminTrackLyrics, getAccessToken, type LyricsAutoSyncJob, type LyricsAutoSyncResult } from "../api";
import { prepareKaraoke, type KaraokeStatusResponse } from "../api/music";
import { buildApiWebSocketUrl } from "../platform/serverConnection";
import { catchError } from "../utils/catchError";
import { notify } from "./notify";
import { describeRequestError } from "./useProfile";

export interface LyricsBackgroundJob {
	itemId: string;
	title: string;
	phase: "idle" | "splitting" | "syncing" | "ready" | "failed";
	stemProgress: number;
	stemStage: string;
	syncMode: "line" | "word";
	syncProgress: number;
	syncStage: string;
	syncElapsedSec: number;
	partialResult: LyricsAutoSyncResult | null;
	result: LyricsAutoSyncResult | null;
	error: string | null;
	modalOpen: boolean;
	snapshotLrc: string;
}

interface InternalRuntime {
	socket: WebSocket | null;
	pollTimer: ReturnType<typeof setInterval> | null;
	elapsedTimer: ReturnType<typeof setInterval> | null;
	onPartial?: (res: LyricsAutoSyncResult) => void;
	onComplete?: (res: LyricsAutoSyncResult) => void;
}

const jobs = reactive(new Map<string, LyricsBackgroundJob>());
const runtimes = new Map<string, InternalRuntime>();

function getRuntime(itemId: string): InternalRuntime {
	let rt = runtimes.get(itemId);
	if (!rt) {
		rt = { socket: null, pollTimer: null, elapsedTimer: null };
		runtimes.set(itemId, rt);
	}
	return rt;
}

function stopRuntime(itemId: string) {
	const rt = runtimes.get(itemId);
	if (!rt) return;
	if (rt.socket) {
		rt.socket.close();
		rt.socket = null;
	}
	if (rt.pollTimer) {
		clearInterval(rt.pollTimer);
		rt.pollTimer = null;
	}
	if (rt.elapsedTimer) {
		clearInterval(rt.elapsedTimer);
		rt.elapsedTimer = null;
	}
}

export function getLyricsBackgroundJob(itemId: string): LyricsBackgroundJob | undefined {
	return jobs.get(itemId);
}

export function ensureLyricsBackgroundJob(itemId: string, title = "Track"): LyricsBackgroundJob {
	let job = jobs.get(itemId);
	if (!job) {
		job = reactive<LyricsBackgroundJob>({
			itemId,
			title,
			phase: "idle",
			stemProgress: 0,
			stemStage: "Preparing vocal & instrumental stems…",
			syncMode: "line",
			syncProgress: 0,
			syncStage: "Starting AI sync…",
			syncElapsedSec: 0,
			partialResult: null,
			result: null,
			error: null,
			modalOpen: true,
			snapshotLrc: "",
		});
		jobs.set(itemId, job);
	} else if (title && title !== "Track") {
		job.title = title;
	}
	return job;
}

export function setLyricsModalOpen(
	itemId: string,
	open: boolean,
	callbacks?: {
		onPartial?: (res: LyricsAutoSyncResult) => void;
		onComplete?: (res: LyricsAutoSyncResult) => void;
	},
) {
	const job = jobs.get(itemId);
	if (job) {
		job.modalOpen = open;
	}
	const rt = getRuntime(itemId);
	if (open && callbacks) {
		rt.onPartial = callbacks.onPartial;
		rt.onComplete = callbacks.onComplete;
	} else if (!open) {
		rt.onPartial = undefined;
		rt.onComplete = undefined;
	}
}

export function consumeCompletedLyricsJobResult(itemId: string): LyricsAutoSyncResult | null {
	const job = jobs.get(itemId);
	if (!job || job.phase !== "ready" || !job.result) return null;
	const res = job.result;
	job.result = null;
	job.partialResult = null;
	job.phase = "idle";
	return res;
}

function reopenLyricsSyncModal(itemId: string, title: string) {
	void import("../components/admin/LyricsSyncModal.vue").then(({ default: LyricsSyncModal }) => {
		void openModal(LyricsSyncModal, { props: { itemId, title } }).catch(() => null);
	});
}

function runStemSplitWebSocket(job: LyricsBackgroundJob): Promise<boolean> {
	return new Promise(async (resolve) => {
		job.phase = "splitting";
		job.stemProgress = 0;
		job.stemStage = "Preparing vocal & instrumental stems…";
		job.error = null;

		const [err, initial] = await catchError(prepareKaraoke(job.itemId, 0));
		if (err) {
			const msg = describeRequestError(err, "Could not start stem separation.");
			job.phase = "failed";
			job.error = msg;
			notify.error(msg, undefined, {
				onClick: () => reopenLyricsSyncModal(job.itemId, job.title),
			});
			resolve(false);
			return;
		}
		job.stemProgress = initial.progress ?? 0;
		if (initial.status === "ready") {
			job.stemProgress = 100;
			resolve(true);
			return;
		}
		if (initial.status === "failed") {
			const msg = initial.error ?? "Stem separation failed.";
			job.phase = "failed";
			job.error = msg;
			notify.error(msg, undefined, {
				onClick: () => reopenLyricsSyncModal(job.itemId, job.title),
			});
			resolve(false);
			return;
		}

		const token = getAccessToken();
		if (!token || typeof WebSocket === "undefined") {
			const msg = "WebSocket connection unavailable for live stem progress.";
			job.phase = "failed";
			job.error = msg;
			notify.error(msg);
			resolve(false);
			return;
		}

		const rt = getRuntime(job.itemId);
		if (rt.socket) {
			rt.socket.close();
			rt.socket = null;
		}

		let settled = false;
		const finish = (ok: boolean) => {
			if (settled) return;
			settled = true;
			if (rt.socket) {
				rt.socket.close();
				rt.socket = null;
			}
			resolve(ok);
		};

		const ws = new WebSocket(buildApiWebSocketUrl("/music/karaoke/live"));
		rt.socket = ws;

		ws.onopen = () => {
			if (rt.socket !== ws) {
				finish(false);
				return;
			}
			ws.send(JSON.stringify({ type: "auth", token }));
		};

		ws.onmessage = (event) => {
			if (rt.socket !== ws) {
				finish(false);
				return;
			}
			let msg: ({ type?: string } & Partial<KaraokeStatusResponse>) | undefined;
			try {
				msg = JSON.parse(String(event.data)) as { type?: string } & Partial<KaraokeStatusResponse>;
			} catch {
				return;
			}
			if (msg.type === "ready") {
				ws.send(JSON.stringify({ type: "subscribe", itemId: job.itemId }));
				return;
			}
			if (msg.type === "chunk" && typeof msg.progress === "number") {
				job.stemProgress = msg.progress;
				return;
			}
			if (msg.type === "status") {
				if (typeof msg.progress === "number") job.stemProgress = msg.progress;
				if (msg.status === "ready") {
					job.stemProgress = 100;
					finish(true);
				} else if (msg.status === "failed") {
					const errMsg = msg.error ?? "Stem separation failed.";
					job.phase = "failed";
					job.error = errMsg;
					notify.error(errMsg, undefined, {
						onClick: () => reopenLyricsSyncModal(job.itemId, job.title),
					});
					finish(false);
				}
			}
		};

		ws.onerror = () => {
			const errMsg = "Lost WebSocket connection while splitting stems.";
			job.phase = "failed";
			job.error = errMsg;
			notify.error(errMsg, undefined, {
				onClick: () => reopenLyricsSyncModal(job.itemId, job.title),
			});
			finish(false);
		};

		ws.onclose = () => {
			if (!settled) finish(false);
		};
	});
}

async function runAutoSyncWebSocket(job: LyricsBackgroundJob, sourceLyrics: string) {
	stopRuntime(job.itemId);
	job.phase = "syncing";
	job.syncProgress = 5;
	job.syncStage = "Starting AI sync…";
	job.syncElapsedSec = 0;
	job.partialResult = null;
	job.result = null;
	job.error = null;
	job.snapshotLrc = sourceLyrics;

	const rt = getRuntime(job.itemId);
	const [err, initial] = await catchError(
		autoSyncAdminTrackLyrics(job.itemId, { lyrics: sourceLyrics, mode: job.syncMode }),
	);
	if (err) {
		const msg = describeRequestError(err, "Could not start AI auto-sync.");
		job.phase = "failed";
		job.error = msg;
		notify.error(msg, undefined, {
			onClick: () => reopenLyricsSyncModal(job.itemId, job.title),
		});
		return;
	}

	if (initial.status === "ready" && initial.result) {
		job.syncProgress = 100;
		job.result = initial.result;
		job.phase = "ready";
		if (job.modalOpen && rt.onComplete) {
			rt.onComplete(initial.result);
			job.result = null;
			job.phase = "idle";
		} else {
			notify.success(`AI lyrics sync ready for "${job.title}" — click to reopen`, {
				autoClose: 10000,
				onClick: () => reopenLyricsSyncModal(job.itemId, job.title),
			});
		}
		return;
	}

	job.syncProgress = initial.progress ?? 5;
	job.syncStage = initial.stage || "Processing…";

	rt.elapsedTimer = setInterval(() => {
		job.syncElapsedSec += 1;
	}, 1000);

	const token = getAccessToken();
	if (!token || typeof WebSocket === "undefined") {
		const msg = "WebSocket connection unavailable for live AI sync updates.";
		job.phase = "failed";
		job.error = msg;
		notify.error(msg);
		return;
	}

	const ws = new WebSocket(buildApiWebSocketUrl("/admin/media/lyrics/live"));
	rt.socket = ws;
	let lastPartialLrc = "";

	ws.onopen = () => {
		if (rt.socket !== ws) {
			ws.close();
			return;
		}
		ws.send(JSON.stringify({ type: "auth", token }));
	};

	ws.onmessage = (event) => {
		if (rt.socket !== ws) {
			ws.close();
			return;
		}
		let msg: ({ type?: string } & Partial<LyricsAutoSyncJob>) | undefined;
		try {
			msg = JSON.parse(String(event.data)) as { type?: string } & Partial<LyricsAutoSyncJob>;
		} catch {
			return;
		}
		if (msg.type === "ready") {
			ws.send(JSON.stringify({ type: "subscribe", itemId: job.itemId }));
			return;
		}
		if (msg.type !== "status") return;

		if (typeof msg.progress === "number") job.syncProgress = msg.progress;
		if (msg.stage) job.syncStage = msg.stage;

		if (msg.status === "processing" && msg.partialResult?.lrc && msg.partialResult.lrc !== lastPartialLrc) {
			lastPartialLrc = msg.partialResult.lrc;
			job.partialResult = msg.partialResult;
			if (job.modalOpen && rt.onPartial) {
				rt.onPartial(msg.partialResult);
			}
		}

		if (msg.status === "ready" && msg.result) {
			stopRuntime(job.itemId);
			job.syncProgress = 100;
			job.partialResult = null;
			job.result = msg.result;
			job.phase = "ready";
			if (job.modalOpen && rt.onComplete) {
				rt.onComplete(msg.result);
				job.result = null;
				job.phase = "idle";
			} else {
				notify.success(`AI lyrics sync ready for "${job.title}" — click to reopen`, {
					autoClose: 10000,
					onClick: () => reopenLyricsSyncModal(job.itemId, job.title),
				});
			}
		} else if (msg.status === "failed") {
			stopRuntime(job.itemId);
			const errMsg = msg.error || "AI auto-sync failed.";
			job.phase = "failed";
			job.error = errMsg;
			notify.error(errMsg, undefined, {
				onClick: () => reopenLyricsSyncModal(job.itemId, job.title),
			});
		}
	};

	ws.onerror = () => {
		if (rt.socket !== ws) return;
		stopRuntime(job.itemId);
		const errMsg = "Lost WebSocket connection for AI lyrics sync.";
		job.phase = "failed";
		job.error = errMsg;
		notify.error(errMsg, undefined, {
			onClick: () => reopenLyricsSyncModal(job.itemId, job.title),
		});
	};

}

export async function startLyricsBackgroundJob(opts: {
	itemId: string;
	title: string;
	targetMode: "line" | "word";
	sourceLyrics: string;
	splitStemsFirst: boolean;
}) {
	const job = ensureLyricsBackgroundJob(opts.itemId, opts.title);
	if (job.phase === "splitting" || job.phase === "syncing") return;
	job.syncMode = opts.targetMode;

	if (opts.splitStemsFirst) {
		const ok = await runStemSplitWebSocket(job);
		if (!ok) return;
		if (!job.modalOpen) {
			notify.info(`Vocal & instrumental stems ready for "${job.title}" — starting AI lyrics sync…`, {
				onClick: () => reopenLyricsSyncModal(job.itemId, job.title),
			});
		}
	}

	await runAutoSyncWebSocket(job, opts.sourceLyrics);
}
