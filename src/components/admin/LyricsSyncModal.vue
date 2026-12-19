<script setup lang="ts">
import { Button } from "@ui-sdk/vue/button";
import { Icon } from "@iconify/vue";
import { ModalContent, ModalDescription, ModalRoot, ModalTitle, useModalContext } from "@kolirt/vue-modal";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { getAdminTrackLyrics, getItemPlaybackInfo, saveAdminTrackLyrics, type LyricsAutoSyncResult, type LyricsStatus } from "../../api";
import { getKaraokeStatus } from "../../api/music";
import { consumeCompletedLyricsJobResult, getLyricsBackgroundJob, setLyricsModalOpen, startLyricsBackgroundJob } from "../../composables/lyricsSyncJobs";
import { notify } from "../../composables/notify";
import { checkLineGrammar } from "../../composables/lyricGrammar";
import { useAudioPlayer } from "../../composables/useAudioPlayer";
import { useCompanions } from "../../composables/useCompanions";
import { describeRequestError } from "../../composables/useProfile";
import { catchError } from "../../utils/catchError";

const props = defineProps<{
	itemId: string;
	title?: string;
}>();

const { companions } = useCompanions();

defineOptions({ modalGroup: "default" });

interface SyncWord {
	uid: number;
	timeMs: number | null;
	text: string;
	confidence?: number | null;
	alternatives?: string[];
}

interface SyncLine {
	uid: number;
	timeMs: number | null;
	endMs: number | null;
	text: string;
	words: SyncWord[];
}

const { close, confirm } = useModalContext<LyricsStatus>();
const globalAudio = useAudioPlayer();

const loading = ref(true);
const saving = ref(false);
const bgJob = computed(() => getLyricsBackgroundJob(props.itemId));
const splittingStems = computed(() => bgJob.value?.phase === "splitting");
const stemSplitProgress = computed(() => bgJob.value?.stemProgress ?? 0);
const stemSplitStage = computed(() => bgJob.value?.stemStage ?? "Preparing vocal & instrumental stems…");
const autoSyncing = computed(() => bgJob.value?.phase === "syncing");
const autoSyncProgress = computed(() => bgJob.value?.syncProgress ?? 0);
const autoSyncStage = computed(() => bgJob.value?.syncStage ?? "");
const autoSyncElapsedSec = computed(() => bgJob.value?.syncElapsedSec ?? 0);
const canContributeToFlixerDb = ref(false);
const showContributePrompt = ref(false);
const preAiSnapshot = ref<SyncLine[] | null>(null);
const loadError = ref("");
const trackTitle = ref(props.title ?? "Track");
const trackArtist = ref("");
const trackAlbum = ref("");
const durationMs = ref(0);
const currentMs = ref(0);
const playing = ref(false);
const playbackRate = ref(1);
const streamUrl = ref("");
const audioEl = ref<HTMLAudioElement | null>(null);
const mode = ref<"sync" | "word" | "raw">("sync");
const twoStepLineSync = ref(true);
const syncPhase = ref<"start" | "end">("start");
const autoFollowPlayback = ref(true);

let nextUid = 1;
const lines = ref<SyncLine[]>([]);
const rawText = ref("");
const activeIndex = ref(0);
const activeWordIndex = ref(0);
const lineRefs = new Map<number, HTMLElement>();
let rafId: number | null = null;
let active = true;
let autoFollowPausedByStamp = false;

const LRC_TAG_RE = /^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/;
const LRC_META_RE = /^\[(ti|ar|al|au|by|offset|length|re|ve):.*\]$/i;
const WORD_TAG_RE = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;

function parseStampMs(mins: string, secs: string, frac?: string): number {
	const fracRaw = frac ?? "0";
	const fracMs = fracRaw.length === 3 ? Number(fracRaw) : fracRaw.length === 2 ? Number(fracRaw) * 10 : Number(fracRaw) * 100;
	return Number(mins) * 60_000 + Number(secs) * 1000 + fracMs;
}

function formatTimeMs(ms: number | null): string {
	if (ms === null || !Number.isFinite(ms) || ms < 0) return "--:--.--";
	const totalCentis = Math.round(ms / 10);
	const mins = Math.floor(totalCentis / 6000);
	const secs = Math.floor((totalCentis % 6000) / 100);
	const centis = totalCentis % 100;
	return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(centis).padStart(2, "0")}`;
}

function isSectionHeaderText(text: string): boolean {
	const t = text.trim();
	return t.startsWith("[") && t.endsWith("]") && !/^\[\d/.test(t);
}

function isNonSyncableLine(line: SyncLine): boolean {
	const t = line.text.trim();
	return !t || isSectionHeaderText(t);
}

function findNextSyncableLine(from: number, step: 1 | -1 = 1): number {
	for (let i = from; i >= 0 && i < lines.value.length; i += step) {
		if (!isNonSyncableLine(lines.value[i])) return i;
	}
	return from;
}

function tokenizeWordsFromText(text: string): SyncWord[] {
	const t = text.trim();
	if (!t || isSectionHeaderText(t)) return [];
	const tokens = t.split(/\s+/).filter(Boolean);
	return tokens.map((word) => ({ uid: nextUid++, timeMs: null, text: word }));
}

function parseWordTags(body: string): { plain: string; words: SyncWord[] } {
	const matches = [...body.matchAll(WORD_TAG_RE)];
	if (matches.length === 0) {
		return { plain: body.trim(), words: tokenizeWordsFromText(body) };
	}
	const words: SyncWord[] = [];
	for (let i = 0; i < matches.length; i++) {
		const m = matches[i];
		const start = m.index! + m[0].length;
		const end = matches[i + 1]?.index ?? body.length;
		const chunk = `${i === 0 ? body.slice(0, m.index) : ""}${body.slice(start, end)}`.trim();
		if (!chunk) continue;
		const timeMs = parseStampMs(m[1], m[2], m[3]);
		// Split multi-word chunks if any, estimating timestamps across parts
		const parts = chunk.split(/\s+/).filter(Boolean);
		if (parts.length === 1) {
			words.push({ uid: nextUid++, timeMs, text: parts[0] });
		} else {
			const nextTagMs = i + 1 < matches.length ? parseStampMs(matches[i + 1][1], matches[i + 1][2], matches[i + 1][3]) : timeMs + parts.length * 400;
			const spanMs = Math.max(parts.length * 40, nextTagMs - timeMs);
			const totalWeight = parts.reduce((sum, p) => sum + Math.max(1, p.length), 0);
			let consumed = 0;
			parts.forEach((p, idx) => {
				const est = idx === 0 ? timeMs : Math.round(timeMs + (consumed / totalWeight) * spanMs);
				consumed += Math.max(1, p.length);
				words.push({ uid: nextUid++, timeMs: est, text: p });
			});
		}
	}
	const plain = words.map((w) => w.text).join(" ").trim();
	return { plain, words };
}

function ensureLineWords(line: SyncLine): SyncWord[] {
	if (isNonSyncableLine(line)) {
		if (line.words.length > 0) line.words = [];
		return line.words;
	}
	if (line.words.length === 0 && line.text.trim()) {
		line.words = tokenizeWordsFromText(line.text);
	}
	return line.words;
}

function syncLineTextFromWords(line: SyncLine) {
	if (line.words.length > 0) {
		line.text = line.words.map((w) => w.text).join(" ");
	}
}

function parseSourceToLines(source: string): SyncLine[] {
	const result: SyncLine[] = [];
	const rawLines = source.replace(/\r\n/g, "\n").split("\n");
	for (const raw of rawLines) {
		const trimmed = raw.trimEnd();
		if (LRC_META_RE.test(trimmed.trim())) continue;
		const match = trimmed.match(LRC_TAG_RE);
		if (match) {
			const timeMs = parseStampMs(match[1], match[2], match[3]);
			const body = trimmed.replace(/^(?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+/, "");
			const { plain, words } = parseWordTags(body);
			// An empty timestamped line right after a synced line without endMs acts as its end-of-line marker
			const prev = result[result.length - 1];
			if (!plain && prev && prev.timeMs !== null && prev.endMs === null && timeMs >= prev.timeMs) {
				prev.endMs = timeMs;
				continue;
			}
			result.push({ uid: nextUid++, timeMs, endMs: null, text: plain, words });
		} else {
			const { plain, words } = parseWordTags(trimmed);
			result.push({ uid: nextUid++, timeMs: null, endMs: null, text: plain, words });
		}
	}
	while (result.length > 0 && result[result.length - 1].timeMs === null && result[result.length - 1].text.trim() === "") {
		result.pop();
	}
	return result;
}

function serializeLinesToLrc(items: SyncLine[]): string {
	const out: string[] = [];
	for (const line of items) {
		const stampedWords = line.words.filter((w) => w.timeMs !== null);
		if (stampedWords.length > 0) {
			const lineStart = line.timeMs ?? stampedWords[0].timeMs!;
			const wordBody = line.words
				.map((w) => (w.timeMs !== null ? `<${formatTimeMs(w.timeMs)}>${w.text}` : w.text))
				.join(" ")
				.trim();
			out.push(`[${formatTimeMs(lineStart)}]${wordBody}`);
			if (line.endMs !== null && line.endMs > lineStart) {
				out.push(`[${formatTimeMs(line.endMs)}]`);
			}
		} else if (line.timeMs !== null) {
			out.push(`[${formatTimeMs(line.timeMs)}]${line.text}`);
			if (line.endMs !== null && line.endMs > line.timeMs) {
				out.push(`[${formatTimeMs(line.endMs)}]`);
			}
		} else {
			out.push(line.text);
		}
	}
	return out.join("\n").trim();
}

const syncedCount = computed(() => lines.value.filter((line) => !isNonSyncableLine(line) && (line.timeMs !== null || line.words.some((w) => w.timeMs !== null))).length);
const syncableLineCount = computed(() => lines.value.filter((line) => !isNonSyncableLine(line)).length);
const wordSyncedCount = computed(() => lines.value.reduce((sum, l) => sum + (isNonSyncableLine(l) ? 0 : l.words.filter((w) => w.timeMs !== null).length), 0));
const totalWordsCount = computed(() => lines.value.reduce((sum, l) => sum + (isNonSyncableLine(l) ? 0 : l.words.length || tokenizeWordsFromText(l.text).length), 0));

const statusLabel = computed<LyricsStatus>(() => {
	if (lines.value.every((l) => l.timeMs === null && !l.text.trim())) return "none";
	if (wordSyncedCount.value > 0) return "word_synced";
	return syncedCount.value > 0 ? "synced" : "unsynced";
});

const playingLineIndex = computed(() => {
	const now = currentMs.value;
	let best = -1;
	for (let i = 0; i < lines.value.length; i++) {
		const line = lines.value[i];
		if (line.timeMs !== null && line.timeMs <= now + 40) {
			if (line.endMs !== null && now > line.endMs) {
				best = -1;
			} else {
				best = i;
			}
		}
	}
	return best;
});

const playingWordIndex = computed(() => {
	const lineIdx = playingLineIndex.value;
	if (lineIdx < 0) return -1;
	const line = lines.value[lineIdx];
	const now = currentMs.value;
	let bestWord = -1;
	for (let j = 0; j < line.words.length; j++) {
		const wt = line.words[j].timeMs;
		if (wt !== null && wt <= now + 40) bestWord = j;
	}
	return bestWord;
});

const playingWordKey = computed(() => {
	const lineIdx = playingLineIndex.value;
	const wordIdx = playingWordIndex.value;
	return lineIdx >= 0 && wordIdx >= 0 ? `${lineIdx}:${wordIdx}` : "";
});

const activeLine = computed(() => lines.value[activeIndex.value] ?? null);

const currentSelectedWord = computed(() => {
	const line = lines.value[activeIndex.value];
	return line?.words[activeWordIndex.value] ?? null;
});

const activeLineGrammarIssues = computed(() =>
	activeLine.value ? checkLineGrammar(activeLine.value.text) : [],
);

const grammarIssueCount = computed(() =>
	lines.value.reduce((count, line) => count + (checkLineGrammar(line.text).length > 0 ? 1 : 0), 0),
);

function applyGrammarFix(lineIdx: number, fixedLine: string) {
	const line = lines.value[lineIdx];
	if (!line) return;
	line.text = fixedLine;
	onLineTextInput(line);
	if (activeWordIndex.value >= line.words.length) {
		activeWordIndex.value = Math.max(0, line.words.length - 1);
	}
}

function jumpToNextGrammarIssue() {
	const totalLines = lines.value.length;
	for (let step = 1; step <= totalLines; step++) {
		const li = (activeIndex.value + step) % totalLines;
		if (checkLineGrammar(lines.value[li].text).length > 0) {
			activeIndex.value = li;
			activeWordIndex.value = 0;
			void nextTick(() => scrollLineIntoView(li));
			return;
		}
	}
}

function normalizeComparableWord(text: string): string {
	return text
		.replace(/[\u2018\u2019\u02bc\u2032]/g, "'")
		.replace(/[\u201c\u201d]/g, '"')
		.replace(/[^\p{L}\p{N}']/gu, "")
		.toLowerCase();
}

const pauseOnUncertainWord = ref(true);
const lastPausedUncertainKey = ref<string | null>(null);
const pauseOnOverlap = ref(true);
const lastPausedOverlapKey = ref<string | null>(null);
const focusedWord = ref<{ lineIdx: number; wordIdx: number } | null>(null);
const previewStopAtMs = ref<number | null>(null);
const previewReturnMs = ref<number | null>(null);
const previewReturnTarget = ref<{ li: number; wi: number } | null>(null);

const MARKER_OFFSET_MODE_KEY = "flixer:lyrics-sync-offset-mode";
const MARKER_OFFSET_MS_KEY = "flixer:lyrics-sync-offset-ms";
const storedOffsetMode = typeof window !== "undefined" ? window.localStorage.getItem(MARKER_OFFSET_MODE_KEY) : null;
const storedOffsetMs = typeof window !== "undefined" ? Number(window.localStorage.getItem(MARKER_OFFSET_MS_KEY)) : NaN;
const markerOffsetMode = ref<"auto" | "manual">(storedOffsetMode === "manual" ? "manual" : "auto");
const markerManualOffsetMs = ref<number>(Number.isFinite(storedOffsetMs) && storedOffsetMs >= 0 && storedOffsetMs <= 1000 ? Math.round(storedOffsetMs) : 180);

watch(markerOffsetMode, (mode) => {
	if (typeof window !== "undefined") window.localStorage.setItem(MARKER_OFFSET_MODE_KEY, mode);
});

watch(markerManualOffsetMs, (ms) => {
	if (typeof window !== "undefined" && Number.isFinite(ms)) {
		window.localStorage.setItem(MARKER_OFFSET_MS_KEY, String(Math.max(0, Math.min(1000, Math.round(ms)))));
	}
});

function computeAutoLeadMs(targetText: string, prevMs: number | null, rawNowMs: number): number {
	const firstToken = targetText.trim().split(/\s+/)[0] ?? "";
	const cleanLen = firstToken.replace(/[^\p{L}\p{N}]/gu, "").length;
	// Base auditory reaction latency (~130ms) + word-length recognition time (~22ms/char, capped at 180ms)
	const ideal = 130 + Math.min(180, cleanLen * 22);
	if (prevMs !== null && rawNowMs > prevMs) {
		const maxSafe = Math.max(0, rawNowMs - (prevMs + 35));
		return Math.min(ideal, maxSafe);
	}
	return Math.min(ideal, rawNowMs);
}

function applyMarkerOffset(rawNowMs: number, targetText: string, prevMs: number | null): number {
	if (markerOffsetMode.value === "manual") {
		const manual = Math.max(0, Math.min(1000, Math.round(markerManualOffsetMs.value) || 0));
		const floor = prevMs !== null && rawNowMs > prevMs ? prevMs + 10 : 0;
		return Math.max(floor, rawNowMs - manual);
	}
	const lead = computeAutoLeadMs(targetText, prevMs, rawNowMs);
	return Math.max(0, rawNowMs - lead);
}

const currentAutoLeadPreviewMs = computed(() => {
	if (mode.value === "word") {
		const w = currentSelectedWord.value;
		if (!w) return 180;
		const { prevMs } = findNeighborWordTimes(activeIndex.value, activeWordIndex.value);
		return computeAutoLeadMs(w.text, prevMs, Math.round(currentMs.value));
	}
	const line = lines.value[activeIndex.value];
	const prevLine = activeIndex.value > 0 ? lines.value[activeIndex.value - 1] : null;
	return computeAutoLeadMs(line?.text ?? "", prevLine?.timeMs ?? null, Math.round(currentMs.value));
});

const focusedWordTarget = computed(() => {
	const fw = focusedWord.value;
	if (!fw) return null;
	return lines.value[fw.lineIdx]?.words[fw.wordIdx] ?? null;
});

function enterWordFocusMode(lineIdx: number, wordIdx: number) {
	selectWord(lineIdx, wordIdx);
	focusedWord.value = { lineIdx, wordIdx };
}

function exitWordFocusMode() {
	focusedWord.value = null;
}

function onScrubBarInput(nextMs: number) {
	seekToMs(nextMs);
	const fw = focusedWord.value;
	const target = focusedWordTarget.value;
	if (fw && target && mode.value === "word") {
		const rounded = Math.max(0, Math.round(nextMs));
		target.timeMs = rounded;
		const line = lines.value[fw.lineIdx];
		if (line && fw.wordIdx === 0) {
			line.timeMs = rounded;
		}
	}
}

const uncertainWordCount = computed(() =>
	lines.value.reduce((sum, l) => sum + l.words.filter((w) => (w.alternatives?.length ?? 0) > 1).length, 0),
);

const overlapInfo = computed(() => {
	const wordKeys = new Set<string>();
	const lineIndices = new Set<number>();

	let prevWord: { lIdx: number; wIdx: number; timeMs: number } | null = null;
	let prevLine: { idx: number; timeMs: number; endMs: number | null } | null = null;

	for (let lIdx = 0; lIdx < lines.value.length; lIdx++) {
		const line = lines.value[lIdx];
		if (isNonSyncableLine(line)) continue;

		if (line.timeMs !== null) {
			if (line.endMs !== null && line.endMs < line.timeMs) {
				lineIndices.add(lIdx);
			}
			if (prevLine) {
				if (line.timeMs <= prevLine.timeMs) {
					lineIndices.add(prevLine.idx);
					lineIndices.add(lIdx);
				}
				if (prevLine.endMs !== null && prevLine.endMs > line.timeMs) {
					lineIndices.add(prevLine.idx);
					lineIndices.add(lIdx);
				}
			}
			prevLine = { idx: lIdx, timeMs: line.timeMs, endMs: line.endMs };
		}

		for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
			const w = line.words[wIdx];
			if (w.timeMs === null) continue;
			if (prevWord && w.timeMs <= prevWord.timeMs) {
				wordKeys.add(`${prevWord.lIdx}:${prevWord.wIdx}`);
				wordKeys.add(`${lIdx}:${wIdx}`);
				lineIndices.add(prevWord.lIdx);
				lineIndices.add(lIdx);
			}
			if (!prevWord || w.timeMs > prevWord.timeMs) {
				prevWord = { lIdx, wIdx, timeMs: w.timeMs };
			}
		}
	}

	return { wordKeys, lineIndices, count: wordKeys.size + lineIndices.size };
});

function resolveOverlaps() {
	let prevLine: SyncLine | null = null;
	let prevLineTimeMs: number | null = null;
	let prevWordTimeMs: number | null = null;

	for (const line of lines.value) {
		if (isNonSyncableLine(line)) continue;
		if (line.timeMs !== null) {
			if (prevLineTimeMs !== null && line.timeMs <= prevLineTimeMs) {
				line.timeMs = prevLineTimeMs + 50;
			}
			if (prevLine !== null && prevLine.endMs !== null && prevLine.endMs > line.timeMs) {
				prevLine.endMs = Math.max(prevLine.timeMs ?? 0, line.timeMs - 10);
			}
			if (line.endMs !== null && line.endMs < line.timeMs) {
				line.endMs = line.timeMs;
			}
			prevLine = line;
			prevLineTimeMs = line.timeMs;
		}

		for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
			const w = line.words[wIdx];
			if (w.timeMs === null) continue;
			if (prevWordTimeMs !== null && w.timeMs <= prevWordTimeMs) {
				w.timeMs = prevWordTimeMs + 20;
				if (wIdx === 0 && (line.timeMs === null || line.timeMs > w.timeMs)) {
					line.timeMs = w.timeMs;
				}
			}
			prevWordTimeMs = w.timeMs;
		}
	}
	lastPausedOverlapKey.value = null;
	notify.success("Resolved overlapping timestamps.");
}

let previewTimer: ReturnType<typeof setTimeout> | null = null;

function stopPreviewTimer() {
	if (previewTimer !== null) {
		clearTimeout(previewTimer);
		previewTimer = null;
	}
}

function finishPreview() {
	const returnMs = previewReturnMs.value;
	const target = previewReturnTarget.value;
	previewStopAtMs.value = null;
	previewReturnMs.value = null;
	previewReturnTarget.value = null;
	stopPreviewTimer();
	if (audioEl.value) {
		audioEl.value.pause();
		if (returnMs !== null) {
			currentMs.value = returnMs;
			audioEl.value.currentTime = returnMs / 1000;
		}
	}
	if (target) {
		activeIndex.value = target.li;
		activeWordIndex.value = target.wi;
	}
	playing.value = false;
	stopRaf();
}

function previewSelectedWord() {
	const w = currentSelectedWord.value;
	const el = audioEl.value;
	if (!w || !el || !streamUrl.value) return;
	stopPreviewTimer();
	const baseMs = w.timeMs ?? currentMs.value;
	const startMs = Math.max(0, baseMs - 200);
	const { nextMs } = findNeighborWordTimes(activeIndex.value, activeWordIndex.value);
	const minWordMs = Math.max(400, w.text.trim().length * 90);
	const spanMs = nextMs !== null && nextMs > baseMs
		? Math.min(2200, Math.max(250, nextMs - baseMs - 20))
		: Math.min(2000, minWordMs + 300);
	const endMs = baseMs + spanMs;

	// Avoid immediate auto-pause on this uncertain word while previewing it
	lastPausedUncertainKey.value = `${activeIndex.value}:${activeWordIndex.value}`;
	previewReturnTarget.value = { li: activeIndex.value, wi: activeWordIndex.value };
	previewReturnMs.value = baseMs;
	previewStopAtMs.value = endMs;
	currentMs.value = startMs;
	el.currentTime = startMs / 1000;
	el.playbackRate = playbackRate.value;

	const armStopTimer = () => {
		stopPreviewTimer();
		const waitMs = Math.max(250, Math.round((endMs - startMs) / Math.max(0.25, playbackRate.value)) + 120);
		previewTimer = setTimeout(() => {
			if (previewStopAtMs.value !== null) {
				finishPreview();
			}
		}, waitMs);
	};

	if (el.paused) {
		void el.play().then(() => {
			playing.value = true;
			startRaf();
			armStopTimer();
		}).catch(() => {
			playing.value = false;
			previewStopAtMs.value = null;
			previewReturnMs.value = null;
			stopPreviewTimer();
		});
	} else {
		playing.value = true;
		startRaf();
		armStopTimer();
	}
}

function jumpToNextOverlap() {
	const totalLines = lines.value.length;
	for (let step = 1; step <= totalLines; step++) {
		const li = (activeIndex.value + step) % totalLines;
		const line = lines.value[li];
		if (mode.value === "word") {
			for (let wi = 0; wi < line.words.length; wi++) {
				if (overlapInfo.value.wordKeys.has(`${li}:${wi}`)) {
					selectWord(li, wi);
					void nextTick(() => scrollLineIntoView(li));
					return;
				}
			}
		}
		if (overlapInfo.value.lineIndices.has(li)) {
			activeIndex.value = li;
			activeWordIndex.value = 0;
			void nextTick(() => scrollLineIntoView(li));
			return;
		}
	}
}

function jumpToNextUncertainWord() {
	const totalLines = lines.value.length;
	for (let step = 0; step < totalLines; step++) {
		const li = (activeIndex.value + step) % totalLines;
		const words = lines.value[li].words;
		const startW = step === 0 ? activeWordIndex.value + 1 : 0;
		for (let wi = startW; wi < words.length; wi++) {
			if ((words[wi].alternatives?.length ?? 0) > 1) {
				selectWord(li, wi);
				void nextTick(() => scrollLineIntoView(li));
				return;
			}
		}
	}
}

function chooseWordAlternative(choice: string) {
	const line = lines.value[activeIndex.value];
	const w = currentSelectedWord.value;
	if (!line || !w) return;
	const key = `${activeIndex.value}:${activeWordIndex.value}`;
	const shouldResume = !playing.value && Boolean(streamUrl.value) && pauseOnUncertainWord.value && lastPausedUncertainKey.value === key;
	w.text = choice;
	w.alternatives = [];
	syncLineTextFromWords(line);
	if (shouldResume) {
		togglePlay();
	}
}

watch(currentMs, (ms, prevMs) => {
	// If the playhead moved before the last-paused uncertain word (e.g. clicking earlier in the song),
	// clear the guard so playing forward will ALWAYS pause on that uncertain word again.
	if (previewStopAtMs.value === null && lastPausedUncertainKey.value) {
		const [liStr, wiStr] = lastPausedUncertainKey.value.split(":");
		const pausedWt = lines.value[Number(liStr)]?.words[Number(wiStr)]?.timeMs ?? null;
		if (pausedWt !== null && ms < pausedWt - 80) {
			lastPausedUncertainKey.value = null;
		}
	}
	if (!playing.value) return;
	if (previewStopAtMs.value !== null) {
		if (ms >= previewStopAtMs.value) {
			finishPreview();
		}
		return;
	}

	if (pauseOnOverlap.value) {
		if (mode.value === "word" && playingLineIndex.value >= 0 && playingWordIndex.value >= 0) {
			const li = playingLineIndex.value;
			const wi = playingWordIndex.value;
			const key = `${li}:${wi}`;
			if (overlapInfo.value.wordKeys.has(key) && key !== lastPausedOverlapKey.value) {
				lastPausedOverlapKey.value = key;
				activeIndex.value = li;
				activeWordIndex.value = wi;
				void nextTick(() => scrollLineIntoView(li));
				if (audioEl.value && !audioEl.value.paused) {
					audioEl.value.pause();
					playing.value = false;
					stopRaf();
				}
				return;
			}
		} else if (playingLineIndex.value >= 0 && overlapInfo.value.lineIndices.has(playingLineIndex.value)) {
			const li = playingLineIndex.value;
			const key = `line:${li}`;
			if (key !== lastPausedOverlapKey.value) {
				lastPausedOverlapKey.value = key;
				activeIndex.value = li;
				void nextTick(() => scrollLineIntoView(li));
				if (audioEl.value && !audioEl.value.paused) {
					audioEl.value.pause();
					playing.value = false;
					stopRaf();
				}
				return;
			}
		}
	}

	if (!pauseOnUncertainWord.value || mode.value !== "word") return;
	let li = playingLineIndex.value;
	let wi = playingWordIndex.value;
	// Also catch any uncertain word crossed between animation frames
	if (typeof prevMs === "number" && ms > prevMs && ms - prevMs < 1000) {
		let crossed: { li: number; wi: number } | null = null;
		for (let i = 0; i < lines.value.length && !crossed; i++) {
			const words = lines.value[i].words;
			for (let j = 0; j < words.length; j++) {
				const wt = words[j].timeMs;
				if (wt !== null && (words[j].alternatives?.length ?? 0) > 1 && wt > prevMs && wt <= ms + 40) {
					if (`${i}:${j}` !== lastPausedUncertainKey.value) {
						crossed = { li: i, wi: j };
						break;
					}
				}
			}
		}
		if (crossed) {
			li = crossed.li;
			wi = crossed.wi;
		}
	}
	if (li < 0 || wi < 0) return;
	const word = lines.value[li]?.words[wi];
	if (!word || (word.alternatives?.length ?? 0) <= 1) return;
	const key = `${li}:${wi}`;
	if (key === lastPausedUncertainKey.value) return;
	lastPausedUncertainKey.value = key;
	activeIndex.value = li;
	activeWordIndex.value = wi;
	void nextTick(() => scrollLineIntoView(li));
	if (audioEl.value && !audioEl.value.paused) {
		audioEl.value.pause();
		playing.value = false;
		stopRaf();
	}
});

function setLineRef(index: number, el: unknown) {
	if (el instanceof HTMLElement) {
		lineRefs.set(index, el);
	} else {
		lineRefs.delete(index);
	}
}

function scrollLineIntoView(index: number) {
	const el = lineRefs.get(index);
	if (el) {
		el.scrollIntoView({ block: "center", behavior: "smooth" });
	}
}

function stopRaf() {
	if (rafId !== null) {
		cancelAnimationFrame(rafId);
		rafId = null;
	}
}

function startRaf() {
	stopRaf();
	const tick = () => {
		if (!active || !audioEl.value) return;
		const ms = Math.round(audioEl.value.currentTime * 1000);
		currentMs.value = ms;
		if (previewStopAtMs.value !== null && ms >= previewStopAtMs.value) {
			finishPreview();
			return;
		}
		if (!audioEl.value.paused) {
			rafId = requestAnimationFrame(tick);
		} else {
			playing.value = false;
			previewStopAtMs.value = null;
			stopPreviewTimer();
			rafId = null;
		}
	};
	rafId = requestAnimationFrame(tick);
}

function onLoadedMetadata() {
	if (audioEl.value && Number.isFinite(audioEl.value.duration) && audioEl.value.duration > 0) {
		durationMs.value = Math.round(audioEl.value.duration * 1000);
	}
}

function togglePlay() {
	const el = audioEl.value;
	if (!el || !streamUrl.value) return;
	if (el.paused) {
		autoFollowPausedByStamp = false;
		if (globalAudio.isPlaying.value) globalAudio.toggle();
		el.playbackRate = playbackRate.value;
		void el.play().then(() => {
			playing.value = true;
			startRaf();
		}).catch(() => {
			playing.value = false;
		});
	} else {
		el.pause();
		playing.value = false;
		stopRaf();
	}
}

function seekToMs(ms: number) {
	autoFollowPausedByStamp = false;
	previewStopAtMs.value = null;
	previewReturnMs.value = null;
	previewReturnTarget.value = null;
	stopPreviewTimer();
	lastPausedUncertainKey.value = null;
	lastPausedOverlapKey.value = null;
	const clamped = Math.max(0, Math.min(durationMs.value || Infinity, ms));
	currentMs.value = clamped;
	if (audioEl.value) {
		audioEl.value.currentTime = clamped / 1000;
	}
}

function seekByMs(deltaMs: number) {
	seekToMs(currentMs.value + deltaMs);
}

function setSpeed(rate: number) {
	playbackRate.value = rate;
	if (audioEl.value) {
		audioEl.value.playbackRate = rate;
	}
}

function selectLine(index: number) {
	autoFollowPausedByStamp = false;
	activeIndex.value = index;
	syncPhase.value = "start";
	activeWordIndex.value = 0;
}

function stampLine(index: number, advance = true) {
	const line = lines.value[index];
	if (!line) return;
	if (isNonSyncableLine(line)) {
		if (advance) {
			const next = findNextSyncableLine(index + 1, 1);
			if (next < lines.value.length && !isNonSyncableLine(lines.value[next])) {
				activeIndex.value = next;
				syncPhase.value = "start";
				void nextTick(() => scrollLineIntoView(activeIndex.value));
			}
		}
		return;
	}
	const rawNow = Math.max(0, Math.round(currentMs.value));
	const prevLineMs = index > 0 ? (lines.value[index - 1]?.timeMs ?? null) : null;
	const now = advance ? applyMarkerOffset(rawNow, line.text, prevLineMs) : rawNow;
	autoFollowPausedByStamp = true;

	if (advance && twoStepLineSync.value) {
		if (syncPhase.value === "start") {
			line.timeMs = now;
			if (line.endMs !== null && line.endMs < now) {
				line.endMs = null;
			}
			syncPhase.value = "end";
		} else {
			if (line.timeMs === null) {
				line.timeMs = now;
			}
			line.endMs = Math.max(line.timeMs, now);
			syncPhase.value = "start";
			const next = findNextSyncableLine(index + 1, 1);
			if (next < lines.value.length && !isNonSyncableLine(lines.value[next])) {
				activeIndex.value = next;
				void nextTick(() => scrollLineIntoView(activeIndex.value));
			}
		}
		return;
	}

	line.timeMs = now;
	if (advance) {
		const next = findNextSyncableLine(index + 1, 1);
		if (next < lines.value.length && !isNonSyncableLine(lines.value[next])) {
			activeIndex.value = next;
			syncPhase.value = "start";
			void nextTick(() => scrollLineIntoView(activeIndex.value));
		}
	}
}

function stampLineEnd(index: number) {
	const line = lines.value[index];
	if (!line) return;
	const now = Math.max(0, Math.round(currentMs.value));
	if (line.timeMs === null) line.timeMs = now;
	line.endMs = Math.max(line.timeMs, now);
}

function nudgeLine(index: number, deltaMs: number) {
	const line = lines.value[index];
	if (!line) return;
	const base = line.timeMs ?? currentMs.value;
	line.timeMs = Math.max(0, Math.round(base + deltaMs));
	if (line.endMs !== null && line.endMs < line.timeMs) {
		line.endMs = line.timeMs;
	}
}

function clearLineTime(index: number) {
	const line = lines.value[index];
	if (!line) return;
	line.timeMs = null;
	line.endMs = null;
	if (index === activeIndex.value) syncPhase.value = "start";
}

function clearLineEnd(index: number) {
	const line = lines.value[index];
	if (!line) return;
	line.endMs = null;
}

function insertLineBefore(index: number) {
	lines.value.splice(index, 0, { uid: nextUid++, timeMs: null, endMs: null, text: "", words: [] });
	selectLine(index);
}

function insertLineAfter(index: number) {
	lines.value.splice(index + 1, 0, { uid: nextUid++, timeMs: null, endMs: null, text: "", words: [] });
	selectLine(index + 1);
}

function removeLine(index: number) {
	if (lines.value.length <= 1) {
		lines.value[0].timeMs = null;
		lines.value[0].endMs = null;
		lines.value[0].text = "";
		lines.value[0].words = [];
		return;
	}
	lines.value.splice(index, 1);
	if (activeIndex.value >= lines.value.length) {
		activeIndex.value = Math.max(0, lines.value.length - 1);
	}
	syncPhase.value = "start";
}

function onLineTextInput(line: SyncLine) {
	// Keep word tokens in sync if text is edited in Line Sync mode (preserve existing timestamps where word counts match)
	const newWords = tokenizeWordsFromText(line.text);
	line.words = newWords.map((w, idx) => ({
		...w,
		timeMs: line.words[idx]?.timeMs ?? null,
	}));
}

function shiftAllTimestamps(deltaMs: number) {
	for (const line of lines.value) {
		if (line.timeMs !== null) line.timeMs = Math.max(0, Math.round(line.timeMs + deltaMs));
		if (line.endMs !== null) line.endMs = Math.max(0, Math.round(line.endMs + deltaMs));
		for (const w of line.words) {
			if (w.timeMs !== null) w.timeMs = Math.max(0, Math.round(w.timeMs + deltaMs));
		}
	}
}

function clearAllTimestamps() {
	for (const line of lines.value) {
		line.timeMs = null;
		line.endMs = null;
		for (const w of line.words) {
			w.timeMs = null;
		}
	}
	syncPhase.value = "start";
}

// --- Word Sync Helpers ---
function firstWordLineIndex(from = 0): number {
	for (let i = from; i < lines.value.length; i++) {
		if (ensureLineWords(lines.value[i]).length > 0) return i;
	}
	return from;
}

function selectWord(lineIdx: number, wordIdx: number) {
	autoFollowPausedByStamp = false;
	activeIndex.value = lineIdx;
	activeWordIndex.value = wordIdx;
	const w = lines.value[lineIdx]?.words[wordIdx];
	if (w && w.timeMs !== null) {
		seekToMs(w.timeMs);
	}
}

function advanceWordCursor(step: 1 | -1) {
	if (lines.value.length === 0) return;
	let li = activeIndex.value;
	let wi = activeWordIndex.value + step;
	if (step === 1) {
		const curWords = ensureLineWords(lines.value[li]);
		if (wi < curWords.length) {
			activeWordIndex.value = wi;
			return;
		}
		for (let next = li + 1; next < lines.value.length; next++) {
			if (ensureLineWords(lines.value[next]).length > 0) {
				activeIndex.value = next;
				activeWordIndex.value = 0;
				void nextTick(() => scrollLineIntoView(next));
				return;
			}
		}
	} else {
		if (wi >= 0) {
			activeWordIndex.value = wi;
			return;
		}
		for (let prev = li - 1; prev >= 0; prev--) {
			const prevWords = ensureLineWords(lines.value[prev]);
			if (prevWords.length > 0) {
				activeIndex.value = prev;
				activeWordIndex.value = prevWords.length - 1;
				void nextTick(() => scrollLineIntoView(prev));
				return;
			}
		}
	}
}

function stampActiveWord(advance = true) {
	const line = lines.value[activeIndex.value];
	if (!line) return;
	const words = ensureLineWords(line);
	const word = words[activeWordIndex.value];
	if (!word) return;

	autoFollowPausedByStamp = true;
	const rawNow = Math.max(0, Math.round(currentMs.value));
	// Prevent rapid double-tap from creating same-ms or sub-10ms overlap with the previous word
	let prevWordTime: number | null = null;
	for (let wi = activeWordIndex.value - 1; wi >= 0; wi--) {
		const t = words[wi].timeMs;
		if (t !== null) {
			prevWordTime = t;
			break;
		}
	}
	if (prevWordTime === null) {
		for (let li = activeIndex.value - 1; li >= 0; li--) {
			const lw = lines.value[li].words;
			for (let wi = lw.length - 1; wi >= 0; wi--) {
				if (lw[wi].timeMs !== null) {
					prevWordTime = lw[wi].timeMs;
					break;
				}
			}
			if (prevWordTime !== null) break;
		}
	}
	let now = advance ? applyMarkerOffset(rawNow, word.text, prevWordTime) : rawNow;
	if (prevWordTime !== null && now <= prevWordTime && prevWordTime - now < 500) {
		now = prevWordTime + 10;
	}
	word.timeMs = now;
	if (activeWordIndex.value === 0 || line.timeMs === null || now < line.timeMs) {
		line.timeMs = now;
	}
	syncLineTextFromWords(line);

	if (advance) {
		// If this was the last word on the line and endMs isn't set, leave endMs or advance cleanly
		advanceWordCursor(1);
	}
}

function findNeighborWordTimes(lineIdx: number, wordIdx: number): { prevMs: number | null; nextMs: number | null } {
	let prevMs: number | null = null;
	let nextMs: number | null = null;
	let seenSelf = false;
	for (let li = 0; li < lines.value.length; li++) {
		const lw = lines.value[li].words;
		for (let wi = 0; wi < lw.length; wi++) {
			if (li === lineIdx && wi === wordIdx) {
				seenSelf = true;
				continue;
			}
			const t = lw[wi].timeMs;
			if (t === null) continue;
			if (!seenSelf) {
				prevMs = t;
			} else {
				nextMs = t;
				return { prevMs, nextMs };
			}
		}
	}
	return { prevMs, nextMs };
}

function nudgeSelectedWord(deltaMs: number) {
	const w = currentSelectedWord.value;
	if (!w) return;
	const base = w.timeMs ?? currentMs.value;
	let next = Math.max(0, Math.round(base + deltaMs));
	const { prevMs, nextMs } = findNeighborWordTimes(activeIndex.value, activeWordIndex.value);
	if (deltaMs < 0 && prevMs !== null && base > prevMs && next <= prevMs) {
		next = prevMs + 10;
	}
	if (deltaMs > 0 && nextMs !== null && base < nextMs && next >= nextMs) {
		next = Math.max(0, nextMs - 10);
	}
	w.timeMs = next;
	const line = lines.value[activeIndex.value];
	if (line && activeWordIndex.value === 0) {
		line.timeMs = w.timeMs;
	}
}

function splitMultiWordChip(lineIdx: number, wordIdx: number) {
	const line = lines.value[lineIdx];
	if (!line) return;
	const words = ensureLineWords(line);
	const target = words[wordIdx];
	if (!target) return;
	const parts = target.text.trim().split(/\s+/).filter(Boolean);
	if (parts.length <= 1) return;

	const startMs = target.timeMs;
	const newWords: SyncWord[] = [];
	if (startMs === null) {
		for (const p of parts) {
			newWords.push({ uid: nextUid++, timeMs: null, text: p });
		}
	} else {
		const { nextMs } = findNeighborWordTimes(lineIdx, wordIdx);
		const fallbackEnd = line.endMs !== null && line.endMs > startMs ? line.endMs : startMs + parts.length * 400;
		const endMs = nextMs !== null && nextMs > startMs ? nextMs : fallbackEnd;
		const spanMs = Math.max(parts.length * 20, endMs - startMs);
		const totalWeight = parts.reduce((sum, p) => sum + Math.max(1, p.length), 0);
		let consumed = 0;
		parts.forEach((p, idx) => {
			const est = idx === 0 ? startMs : Math.min(endMs - (parts.length - idx) * 10, Math.round(startMs + (consumed / totalWeight) * spanMs));
			consumed += Math.max(1, p.length);
			newWords.push({ uid: nextUid++, timeMs: Math.max(startMs + idx * 10, est), text: p });
		});
	}

	words.splice(wordIdx, 1, ...newWords);
	syncLineTextFromWords(line);
	activeIndex.value = lineIdx;
	activeWordIndex.value = wordIdx;
}

function clearSelectedWord() {
	const w = currentSelectedWord.value;
	if (!w) return;
	w.timeMs = null;
}

function clearLineWords(lineIdx: number) {
	const line = lines.value[lineIdx];
	if (!line) return;
	for (const w of line.words) {
		w.timeMs = null;
	}
}

function findLineIndexForScrub(ms: number): number {
	if (playingLineIndex.value >= 0) return playingLineIndex.value;
	let candidate = -1;
	for (let i = 0; i < lines.value.length; i++) {
		const line = lines.value[i];
		if (isNonSyncableLine(line)) continue;
		if (line.timeMs !== null && line.timeMs <= ms) {
			candidate = i;
		}
	}
	if (candidate >= 0) return candidate;
	const first = findNextSyncableLine(0, 1);
	return first < lines.value.length ? first : 0;
}

const dragWordOrigin = ref<{ lineIdx: number; wordIdx: number } | null>(null);

function onSelectedWordTextInput() {
	const line = lines.value[activeIndex.value];
	if (!line) return;
	syncLineTextFromWords(line);
}

function moveWordBetween(fromLineIdx: number, fromWordIdx: number, toLineIdx: number, toWordIdx: number) {
	const srcLine = lines.value[fromLineIdx];
	const dstLine = lines.value[toLineIdx];
	if (!srcLine || !dstLine || isSectionHeaderText(dstLine.text)) return;
	const srcWords = ensureLineWords(srcLine);
	const dstWords = ensureLineWords(dstLine);
	if (fromWordIdx < 0 || fromWordIdx >= srcWords.length) return;

	const [moved] = srcWords.splice(fromWordIdx, 1);
	if (!moved) return;

	let insertIdx = Math.max(0, Math.min(toWordIdx, dstWords.length));
	if (fromLineIdx === toLineIdx && fromWordIdx < toWordIdx) {
		insertIdx = Math.max(0, Math.min(toWordIdx, dstWords.length));
	}
	dstWords.splice(insertIdx, 0, moved);

	syncLineTextFromWords(srcLine);
	if (srcLine !== dstLine) {
		syncLineTextFromWords(dstLine);
	}
	activeIndex.value = toLineIdx;
	activeWordIndex.value = insertIdx;
}

function moveSelectedWord(delta: -1 | 1) {
	const line = lines.value[activeIndex.value];
	if (!line) return;
	const words = ensureLineWords(line);
	const targetIdx = activeWordIndex.value + delta;
	if (targetIdx >= 0 && targetIdx < words.length) {
		moveWordBetween(activeIndex.value, activeWordIndex.value, activeIndex.value, targetIdx);
		return;
	}
	// Cross line boundary to adjacent non-section line
	const step = delta;
	for (let li = activeIndex.value + step; li >= 0 && li < lines.value.length; li += step) {
		const adj = lines.value[li];
		if (!adj || isSectionHeaderText(adj.text)) continue;
		const adjWords = ensureLineWords(adj);
		const destIdx = step === -1 ? adjWords.length : 0;
		moveWordBetween(activeIndex.value, activeWordIndex.value, li, destIdx);
		void nextTick(() => scrollLineIntoView(li));
		return;
	}
}

function addWordAfterSelected() {
	const line = lines.value[activeIndex.value];
	if (!line || isSectionHeaderText(line.text)) return;
	const words = ensureLineWords(line);
	const insertIdx = Math.min(words.length, Math.max(0, activeWordIndex.value + 1));
	words.splice(insertIdx, 0, { uid: nextUid++, text: "word", timeMs: null });
	syncLineTextFromWords(line);
	activeWordIndex.value = insertIdx;
}

function removeSelectedWord() {
	const line = lines.value[activeIndex.value];
	if (!line) return;
	const words = ensureLineWords(line);
	if (activeWordIndex.value < 0 || activeWordIndex.value >= words.length) return;
	words.splice(activeWordIndex.value, 1);
	syncLineTextFromWords(line);
	if (words.length > 0) {
		activeWordIndex.value = Math.min(activeWordIndex.value, words.length - 1);
	} else {
		activeWordIndex.value = 0;
	}
}

function onWordDragStart(lineIdx: number, wordIdx: number, e: DragEvent) {
	dragWordOrigin.value = { lineIdx, wordIdx };
	if (e.dataTransfer) {
		e.dataTransfer.effectAllowed = "move";
		e.dataTransfer.setData("text/plain", `${lineIdx}:${wordIdx}`);
	}
}

function onWordDrop(targetLineIdx: number, targetWordIdx: number) {
	const origin = dragWordOrigin.value;
	dragWordOrigin.value = null;
	if (!origin) return;
	if (origin.lineIdx === targetLineIdx && origin.wordIdx === targetWordIdx) return;
	moveWordBetween(origin.lineIdx, origin.wordIdx, targetLineIdx, targetWordIdx);
}

function switchMode(next: "sync" | "word" | "raw") {
	if (next === mode.value) return;
	if (next === "raw") {
		rawText.value = serializeLinesToLrc(lines.value);
		mode.value = next;
		return;
	}
	if (mode.value === "raw") {
		lines.value = parseSourceToLines(rawText.value);
		syncPhase.value = "start";
	}
	const scrubLineIdx = findLineIndexForScrub(currentMs.value);
	if (next === "word") {
		for (const line of lines.value) ensureLineWords(line);
		const targetLineIdx = firstWordLineIndex(scrubLineIdx);
		activeIndex.value = targetLineIdx;
		const words = lines.value[targetLineIdx]?.words ?? [];
		let wordIdx = 0;
		for (let i = 0; i < words.length; i++) {
			const wt = words[i].timeMs;
			if (wt !== null && wt <= currentMs.value) wordIdx = i;
		}
		activeWordIndex.value = wordIdx;
	} else {
		activeIndex.value = scrubLineIdx;
		syncPhase.value = "start";
	}
	mode.value = next;
	void nextTick(() => scrollLineIntoView(activeIndex.value));
}

function stripTimestampsInRaw() {
	const plain = rawText.value
		.replace(/\r\n/g, "\n")
		.split("\n")
		.filter((line) => !LRC_META_RE.test(line.trim()))
		.map((line) => line.replace(/^(?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+/, "").replace(WORD_TAG_RE, "").trim())
		.filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0))
		.join("\n");
	rawText.value = plain;
}

function applyRawToSync() {
	lines.value = parseSourceToLines(rawText.value);
	activeIndex.value = Math.max(0, findNextSyncableLine(0, 1));
	activeWordIndex.value = 0;
	syncPhase.value = "start";
	mode.value = "sync";
}

function clickWordSyncLine(lineIdx: number) {
	const line = lines.value[lineIdx];
	if (!line) return;
	autoFollowPausedByStamp = false;
	activeIndex.value = lineIdx;
	activeWordIndex.value = 0;
	if (line.timeMs !== null) {
		seekToMs(line.timeMs);
	}
}

function isTextInputTarget(target: HTMLElement | null): boolean {
	if (!target) return false;
	if (target.isContentEditable) return true;
	const tag = target.tagName.toLowerCase();
	if (tag === "textarea" || tag === "select") return true;
	if (tag === "input") {
		const type = (target as HTMLInputElement).type.toLowerCase();
		return type !== "range" && type !== "checkbox" && type !== "radio" && type !== "button" && type !== "submit" && type !== "reset";
	}
	return false;
}

function onKeyUp(e: KeyboardEvent) {
	if (mode.value === "raw") return;
	if (e.code !== "Space" && e.code !== "Enter") return;
	if (isTextInputTarget(e.target as HTMLElement | null)) return;
	e.preventDefault();
	e.stopPropagation();
}

function onKeyDown(e: KeyboardEvent) {
	if (mode.value === "raw") return;
	const target = e.target as HTMLElement | null;
	if (isTextInputTarget(target)) {
		return;
	}

	if (e.code === "Space") {
		e.preventDefault();
		e.stopPropagation();
		if (target && typeof target.blur === "function") {
			target.blur();
		}
		togglePlay();
		return;
	}

	if (e.code === "Enter") {
		e.preventDefault();
		e.stopPropagation();
		if (target && typeof target.blur === "function") {
			target.blur();
		}
		if (lines.value.length === 0) return;
		if (mode.value === "word") {
			stampActiveWord(true);
		} else {
			stampLine(activeIndex.value, true);
		}
		return;
	}

	if (e.code === "KeyP" || e.code === "KeyK") {
		e.preventDefault();
		togglePlay();
		return;
	}

	if (mode.value === "word") {
		if (e.code === "ArrowRight") {
			e.preventDefault();
			advanceWordCursor(1);
			return;
		}
		if (e.code === "ArrowLeft") {
			e.preventDefault();
			advanceWordCursor(-1);
			return;
		}
		if (e.code === "ArrowDown") {
			e.preventDefault();
			activeIndex.value = firstWordLineIndex(Math.min(lines.value.length - 1, activeIndex.value + 1));
			activeWordIndex.value = 0;
			scrollLineIntoView(activeIndex.value);
			return;
		}
		if (e.code === "ArrowUp") {
			e.preventDefault();
			for (let i = activeIndex.value - 1; i >= 0; i--) {
				if (ensureLineWords(lines.value[i]).length > 0) {
					activeIndex.value = i;
					activeWordIndex.value = 0;
					scrollLineIntoView(i);
					break;
				}
			}
			return;
		}
		if (e.code === "Backspace" || e.code === "Delete") {
			e.preventDefault();
			const cur = currentSelectedWord.value;
			if (cur && cur.timeMs !== null) {
				cur.timeMs = null;
			} else {
				advanceWordCursor(-1);
				if (currentSelectedWord.value) currentSelectedWord.value.timeMs = null;
			}
			return;
		}
		return;
	}

	// Line Sync shortcuts
	if (e.code === "ArrowDown") {
		e.preventDefault();
		const next = findNextSyncableLine(activeIndex.value + 1, 1);
		if (next < lines.value.length && !isNonSyncableLine(lines.value[next])) {
			selectLine(next);
			scrollLineIntoView(activeIndex.value);
		}
		return;
	}
	if (e.code === "ArrowUp") {
		e.preventDefault();
		const prev = findNextSyncableLine(activeIndex.value - 1, -1);
		if (prev >= 0 && !isNonSyncableLine(lines.value[prev])) {
			selectLine(prev);
			scrollLineIntoView(activeIndex.value);
		}
		return;
	}
	if (e.code === "ArrowLeft") {
		e.preventDefault();
		seekByMs(-2000);
		return;
	}
	if (e.code === "ArrowRight") {
		e.preventDefault();
		seekByMs(2000);
		return;
	}
	if (e.code === "Backspace" || e.code === "Delete") {
		e.preventDefault();
		const current = lines.value[activeIndex.value];
		if (twoStepLineSync.value && current) {
			if (syncPhase.value === "end") {
				current.timeMs = null;
				syncPhase.value = "start";
			} else if (current.endMs !== null) {
				current.endMs = null;
				syncPhase.value = "end";
			} else if (current.timeMs !== null) {
				current.timeMs = null;
				syncPhase.value = "start";
			} else if (activeIndex.value > 0) {
				activeIndex.value -= 1;
				lines.value[activeIndex.value].endMs = null;
				syncPhase.value = "end";
				scrollLineIntoView(activeIndex.value);
			}
		} else if (current && current.timeMs !== null) {
			current.timeMs = null;
		} else if (activeIndex.value > 0) {
			activeIndex.value -= 1;
			lines.value[activeIndex.value].timeMs = null;
			scrollLineIntoView(activeIndex.value);
		}
	}
}

watch([playingLineIndex, playingWordIndex], ([lineIdx, wordIdx]) => {
	if (!autoFollowPlayback.value || lineIdx < 0) return;
	if (!autoFollowPausedByStamp && playing.value) {
		activeIndex.value = lineIdx;
		if (mode.value === "word") {
			activeWordIndex.value = wordIdx >= 0 ? wordIdx : 0;
		}
	}
	if (!autoFollowPausedByStamp) {
		void nextTick(() => scrollLineIntoView(lineIdx));
	}
});

watch(autoFollowPlayback, (enabled) => {
	if (enabled) autoFollowPausedByStamp = false;
});

function snapshotCurrentLines(): SyncLine[] {
	return lines.value.map((l) => ({
		...l,
		words: l.words.map((w) => ({ ...w, alternatives: w.alternatives ? [...w.alternatives] : undefined })),
	}));
}

function applyAutoSyncResult(res: LyricsAutoSyncResult, snapshot: SyncLine[], isFinal = true) {
	if (!preAiSnapshot.value) {
		preAiSnapshot.value = snapshot;
	}
	const parsed = parseSourceToLines(res.lrc);
	// Attach word possibilities & confidence from AI alignment result
	if (Array.isArray(res.lines) && res.lines.length === parsed.length) {
		for (let i = 0; i < parsed.length; i++) {
			const aiWords = res.lines[i]?.words ?? [];
			const pWords = parsed[i]?.words ?? [];
			for (let j = 0; j < pWords.length && j < aiWords.length; j++) {
				pWords[j].confidence = aiWords[j].confidence ?? null;
				const alts = aiWords[j].alternatives ?? [];
				const distinctNorm = new Set(alts.map((a) => normalizeComparableWord(a)).filter(Boolean));
				if (alts.length > 1 && distinctNorm.size > 1) {
					pWords[j].alternatives = [...alts];
				}
			}
		}
	}
	lines.value = parsed;
	rawText.value = res.lrc;
	if (isFinal) {
		activeIndex.value = Math.max(0, findNextSyncableLine(0, 1));
		activeWordIndex.value = 0;
		syncPhase.value = "start";
	} else if (parsed.length > 0) {
		const lastSyncable = findNextSyncableLine(parsed.length - 1, -1);
		if (lastSyncable >= 0) {
			void nextTick(() => scrollLineIntoView(lastSyncable));
		}
	}
	mode.value = res.mode === "word" ? "word" : "sync";
	if (isFinal) {
		const via = res.usedVocalStem ? " using vocal stem" : "";
		const uncertain = uncertainWordCount.value > 0 ? ` (${uncertainWordCount.value} uncertain word(s) to review)` : "";
		notify.success(
			res.mode === "word"
				? `Word-by-word sync predicted${via}${uncertain}.`
				: `Line-by-line sync predicted${via}${uncertain}.`,
		);
	}
}

const pendingAutoSyncMode = ref<"line" | "word" | null>(null);

async function requestAutoSync(targetMode: "line" | "word") {
	if (autoSyncing.value || splittingStems.value) return;
	const [, status] = await catchError(getKaraokeStatus(props.itemId));
	if (status?.status === "ready") {
		void runAutoSync(targetMode, false);
		return;
	}
	pendingAutoSyncMode.value = targetMode;
}

async function confirmAutoSync(splitFirst: boolean) {
	const targetMode = pendingAutoSyncMode.value;
	pendingAutoSyncMode.value = null;
	if (!targetMode) return;
	void runAutoSync(targetMode, splitFirst);
}

async function runAutoSync(targetMode: "line" | "word", splitStemsFirst = false) {
	if (autoSyncing.value || splittingStems.value) return;
	const sourceText = mode.value === "raw" ? rawText.value : serializeLinesToLrc(lines.value);
	setLyricsModalOpen(props.itemId, true, {
		onPartial: (partial) => applyAutoSyncResult(partial, snapshotCurrentLines(), false),
		onComplete: (finalRes) => applyAutoSyncResult(finalRes, snapshotCurrentLines(), true),
	});
	await startLyricsBackgroundJob({
		itemId: props.itemId,
		title: trackTitle.value,
		targetMode,
		sourceLyrics: sourceText,
		splitStemsFirst,
	});
}

function revertAiSync() {
	if (!preAiSnapshot.value) return;
	lines.value = preAiSnapshot.value;
	preAiSnapshot.value = null;
	activeIndex.value = Math.max(0, findNextSyncableLine(0, 1));
	activeWordIndex.value = 0;
	notify.info("Reverted AI sync prediction.");
}

async function performSave(contributeToFlixerDb: boolean) {
	showContributePrompt.value = false;
	saving.value = true;
	const finalLyrics = mode.value === "raw" ? rawText.value.trim() : serializeLinesToLrc(lines.value);
	const [err, res] = await catchError(saveAdminTrackLyrics(props.itemId, finalLyrics, contributeToFlixerDb));
	saving.value = false;
	if (err) {
		notify.error(describeRequestError(err, "Could not save lyrics."));
		return;
	}
	const baseMsg = res.status === "word_synced" ? "Word-by-word synced lyrics saved" : res.status === "synced" ? "Synced lyrics saved" : res.status === "unsynced" ? "Unsynced lyrics saved" : "Lyrics cleared";
	if (res.flixerDbUpdated) {
		notify.success(`${baseMsg} and contributed to FlixerDB.`);
	} else if (res.flixerDbError) {
		notify.info(`${baseMsg} locally (FlixerDB not updated: ${res.flixerDbError}).`);
	} else {
		notify.success(`${baseMsg}.`);
	}
	confirm(res.status);
}

function handleSave() {
	if (overlapInfo.value.count > 0) {
		notify.error("Resolve all overlapping timestamps (highlighted in red) before saving.");
		jumpToNextOverlap();
		return;
	}
	const finalLyrics = mode.value === "raw" ? rawText.value.trim() : serializeLinesToLrc(lines.value);
	if (canContributeToFlixerDb.value && finalLyrics.length > 0) {
		showContributePrompt.value = true;
		return;
	}
	void performSave(false);
}

onMounted(async () => {
	window.addEventListener("keydown", onKeyDown, true);
	window.addEventListener("keyup", onKeyUp, true);
	const [lyricsResult, playbackResult] = await Promise.all([
		catchError(getAdminTrackLyrics(props.itemId)),
		catchError(getItemPlaybackInfo(props.itemId)),
	]);

	if (!active) return;
	loading.value = false;

	const [lyricsErr, lyricsData] = lyricsResult;
	if (lyricsErr) {
		loadError.value = describeRequestError(lyricsErr, "Could not load track lyrics.");
		return;
	}

	trackTitle.value = lyricsData.title || props.title || "Track";
	trackArtist.value = lyricsData.artist;
	trackAlbum.value = lyricsData.album;
	durationMs.value = lyricsData.durationMs;
	canContributeToFlixerDb.value = Boolean(lyricsData.canContributeToFlixerDb);

	const source = lyricsData.lyrics ?? "";
	rawText.value = source;
	lines.value = parseSourceToLines(source);
	activeIndex.value = Math.max(0, findNextSyncableLine(0, 1));
	if (lines.value.length === 0) {
		mode.value = "raw";
	} else if (lines.value.some((l) => l.words.some((w) => w.timeMs !== null))) {
		mode.value = "word";
	}

	const [pbErr, pbData] = playbackResult;
	if (!pbErr && pbData?.mediaSource?.streamUrl) {
		streamUrl.value = pbData.mediaSource.streamUrl;
	}

	setLyricsModalOpen(props.itemId, true, {
		onPartial: (partial) => applyAutoSyncResult(partial, snapshotCurrentLines(), false),
		onComplete: (finalRes) => applyAutoSyncResult(finalRes, snapshotCurrentLines(), true),
	});
	const completed = consumeCompletedLyricsJobResult(props.itemId);
	if (completed) {
		applyAutoSyncResult(completed, snapshotCurrentLines(), true);
	} else if (bgJob.value?.phase === "syncing" && bgJob.value.partialResult) {
		applyAutoSyncResult(bgJob.value.partialResult, snapshotCurrentLines(), false);
	}
});

onBeforeUnmount(() => {
	active = false;
	window.removeEventListener("keydown", onKeyDown, true);
	window.removeEventListener("keyup", onKeyUp, true);
	setLyricsModalOpen(props.itemId, false);
	stopRaf();
	if (audioEl.value) {
		audioEl.value.pause();
		audioEl.value.src = "";
	}
});
</script>

<template>
	<ModalRoot class="flex items-center justify-center p-4">
		<ModalContent class="flixer-modal-card flex max-h-[calc(100dvh-2rem)] w-full max-w-5xl flex-col rounded-xl border border-flixer-border bg-flixer-surface p-5 text-flixer-text shadow-2xl shadow-black/60">
			<header class="flixer-modal-header flex flex-wrap items-start justify-between gap-3 border-b border-flixer-border/70 pb-3">
				<div class="min-w-0">
					<div class="flex items-center gap-2.5">
						<ModalTitle class="truncate text-lg font-semibold text-white">
							Lyrics Sync Studio — {{ trackTitle }}
						</ModalTitle>
						<span
							class="inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold"
							:class="statusLabel === 'word_synced'
								? 'bg-cyan-500/20 text-cyan-300'
								: statusLabel === 'synced'
									? 'bg-emerald-500/20 text-emerald-300'
									: statusLabel === 'unsynced'
										? 'bg-amber-500/20 text-amber-300'
										: 'bg-white/10 text-flixer-muted'"
						>
							{{ statusLabel === "word_synced" ? `Word-by-word (${wordSyncedCount}/${totalWordsCount})` : statusLabel === "synced" ? `Synced (${syncedCount}/${syncableLineCount})` : statusLabel === "unsynced" ? "Unsynced" : "No lyrics" }}
						</span>
					</div>
					<ModalDescription class="mt-0.5 text-xs text-flixer-muted">
						<span v-if="trackArtist">{{ trackArtist }}</span>
						<span v-if="trackArtist && trackAlbum"> · </span>
						<span v-if="trackAlbum">{{ trackAlbum }}</span>
						<span v-if="trackArtist || trackAlbum"> — </span>
						<template v-if="mode === 'word'">
							Press <kbd class="rounded border border-flixer-border bg-flixer-background px-1.5 py-0.5 font-mono text-[10px] text-white">Space</kbd> to play/pause, and tap <kbd class="rounded border border-flixer-border bg-flixer-background px-1.5 py-0.5 font-mono text-[10px] text-white">Enter</kbd> on each word.
						</template>
						<template v-else-if="twoStepLineSync">
							Press <kbd class="rounded border border-flixer-border bg-flixer-background px-1.5 py-0.5 font-mono text-[10px] text-white">Space</kbd> to play/pause, and tap <kbd class="rounded border border-flixer-border bg-flixer-background px-1.5 py-0.5 font-mono text-[10px] text-white">Enter</kbd> for line start &amp; again for line end.
						</template>
						<template v-else>
							Press <kbd class="rounded border border-flixer-border bg-flixer-background px-1.5 py-0.5 font-mono text-[10px] text-white">Space</kbd> to play/pause, and tap <kbd class="rounded border border-flixer-border bg-flixer-background px-1.5 py-0.5 font-mono text-[10px] text-white">Enter</kbd> on each line start.
						</template>
					</ModalDescription>
				</div>

				<div class="flex items-center gap-1.5">
					<button
						type="button"
						class="rounded-lg border px-3 py-1.5 text-xs font-semibold transition"
						:class="mode === 'sync' ? 'border-flixer-accent/60 bg-flixer-primary/20 text-white' : 'border-flixer-border/60 bg-flixer-background/40 text-flixer-muted hover:text-white'"
						@click="switchMode('sync')"
					>
						Line Sync
					</button>
					<button
						type="button"
						class="rounded-lg border px-3 py-1.5 text-xs font-semibold transition"
						:class="mode === 'word' ? 'border-flixer-accent/60 bg-flixer-primary/20 text-white' : 'border-flixer-border/60 bg-flixer-background/40 text-flixer-muted hover:text-white'"
						@click="switchMode('word')"
					>
						Word Sync
					</button>
					<button
						type="button"
						class="rounded-lg border px-3 py-1.5 text-xs font-semibold transition"
						:class="mode === 'raw' ? 'border-flixer-accent/60 bg-flixer-primary/20 text-white' : 'border-flixer-border/60 bg-flixer-background/40 text-flixer-muted hover:text-white'"
						@click="switchMode('raw')"
					>
						Paste / Raw LRC
					</button>
				</div>
			</header>

			<!-- Audio Player Controls -->
			<div class="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-flixer-border/70 bg-flixer-background/70 px-3 py-2.5">
				<audio
					ref="audioEl"
					:src="streamUrl"
					preload="auto"
					@loadedmetadata="onLoadedMetadata"
					@ended="playing = false; stopRaf()"
				/>

				<Button
					type="button"
					class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-0 bg-flixer-primary text-white hover:brightness-110 disabled:opacity-40"
					:disabled="!streamUrl"
					:aria-label="playing ? 'Pause' : 'Play'"
					@click="togglePlay"
				>
					<Icon :icon="playing ? 'lucide:pause' : 'lucide:play'" class="size-4" />
				</Button>

				<Button
					type="button"
					class="h-8 rounded border border-flixer-border bg-flixer-surface px-2 text-xs text-flixer-text hover:bg-white/10"
					:disabled="!streamUrl"
					@click="seekByMs(-2000)"
				>
					-2s
				</Button>
				<Button
					type="button"
					class="h-8 rounded border border-flixer-border bg-flixer-surface px-2 text-xs text-flixer-text hover:bg-white/10"
					:disabled="!streamUrl"
					@click="seekByMs(2000)"
				>
					+2s
				</Button>

				<div class="flex min-w-44 flex-1 items-center gap-2.5">
					<span class="w-16 shrink-0 font-mono text-xs text-white">{{ formatTimeMs(currentMs) }}</span>
					<input
						type="range"
						class="h-1.5 w-full cursor-pointer accent-flixer-accent"
						min="0"
						:max="Math.max(durationMs, 1000)"
						step="10"
						:value="currentMs"
						:disabled="!streamUrl"
						@input="onScrubBarInput(Number(($event.target as HTMLInputElement).value))"
					/>
					<span class="w-16 shrink-0 text-right font-mono text-xs text-flixer-muted">{{ formatTimeMs(durationMs) }}</span>
				</div>

				<div class="flex items-center gap-1">
					<button
						v-for="rate in [0.5, 0.75, 1, 1.25]"
						:key="rate"
						type="button"
						class="rounded border px-2 py-1 text-[11px] font-semibold transition"
						:class="playbackRate === rate ? 'border-flixer-accent bg-flixer-primary/25 text-white' : 'border-flixer-border/70 bg-flixer-surface text-flixer-muted hover:text-white'"
						@click="setSpeed(rate)"
					>
						{{ rate }}x
					</button>
				</div>
			</div>

			<div v-if="pendingAutoSyncMode" class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-flixer-accent/60 bg-flixer-primary/15 px-3.5 py-2.5 text-xs">
				<span class="font-medium text-white">Split vocal &amp; instrumental stems first for more accurate AI sync results?</span>
				<div class="flex flex-wrap items-center gap-2">
					<button type="button" class="rounded border border-flixer-border bg-flixer-background px-2.5 py-1 text-xs font-semibold text-flixer-text hover:bg-white/10" @click="pendingAutoSyncMode = null">
						Cancel
					</button>
					<button type="button" class="rounded border border-flixer-border bg-flixer-surface px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/15" @click="confirmAutoSync(false)">
						Sync Without Splitting
					</button>
					<button type="button" class="rounded border-0 bg-flixer-primary px-3 py-1 text-xs font-semibold text-white hover:brightness-110" @click="confirmAutoSync(true)">
						Split Stems &amp; Auto-Sync
					</button>
				</div>
			</div>

			<div v-if="splittingStems" class="mt-3 rounded-lg border border-amber-500/50 bg-amber-500/10 px-3.5 py-2.5 text-xs">
				<div class="flex items-center justify-between gap-2">
					<span class="font-semibold text-amber-200">{{ stemSplitStage }} ({{ stemSplitProgress }}%)</span>
					<span class="text-amber-200/80">Safe to close — we'll notify you when done</span>
				</div>
				<div class="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10" role="progressbar" :aria-valuenow="stemSplitProgress" aria-valuemin="0" aria-valuemax="100">
					<div class="h-full rounded-full bg-amber-400 transition-all duration-300" :style="{ width: `${Math.max(4, stemSplitProgress)}%` }" />
				</div>
			</div>

			<div v-if="autoSyncing" class="mt-3 rounded-lg border border-flixer-accent/50 bg-flixer-primary/15 px-3.5 py-2.5 text-xs">
				<div class="flex items-center justify-between gap-2">
					<span class="font-semibold text-white">{{ autoSyncStage || "Predicting lyrics sync…" }} ({{ autoSyncProgress }}%)</span>
					<span class="font-mono text-flixer-muted">{{ autoSyncElapsedSec }}s · Safe to close — we'll notify you</span>
				</div>
				<div class="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
					<div class="h-full bg-flixer-accent transition-all duration-300" :style="{ width: `${Math.max(5, autoSyncProgress)}%` }" />
				</div>
			</div>

			<div v-if="loading" class="flex flex-1 items-center justify-center py-12 text-sm text-flixer-muted">
				Loading track &amp; lyrics…
			</div>
			<div v-else-if="loadError" class="my-4 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">
				{{ loadError }}
			</div>

			<!-- Line Sync Mode -->
			<template v-else-if="mode === 'sync'">
				<div class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 py-2 text-xs">
					<div class="flex flex-wrap items-center gap-1.5">
						<Button
							type="button"
							class="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded border-0 bg-flixer-primary px-3 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50"
							:disabled="lines.length === 0"
							@click="!playing && streamUrl ? togglePlay() : stampLine(activeIndex, true)"
						>
							<Icon icon="lucide:timer" class="size-3.5 shrink-0" />
							<span>
								{{ !playing && streamUrl
									? "Play (Space)"
									: twoStepLineSync
										? (syncPhase === "start" ? "Mark Start (Enter)" : "Mark End & Next (Enter)")
										: "Stamp Line (Enter)" }}
							</span>
						</Button>
						<Button
							v-if="companions.ai"
							type="button"
							class="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded border border-flixer-accent/50 bg-flixer-primary/20 px-2.5 text-xs font-semibold text-white hover:bg-flixer-primary/35 disabled:opacity-50"
							:disabled="autoSyncing || splittingStems"
							@click="requestAutoSync('line')"
						>
							<Icon icon="lucide:wand-sparkles" class="size-3.5 shrink-0" />
							<span>{{ autoSyncing ? "Predicting…" : "Auto-Sync Lines (AI)" }}</span>
						</Button>
						<button
							v-if="preAiSnapshot"
							type="button"
							class="rounded border border-amber-500/40 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/15"
							@click="revertAiSync"
						>
							Revert AI
						</button>
						<button
							v-if="uncertainWordCount > 0"
							type="button"
							class="rounded border border-amber-500/50 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
							@click="jumpToNextUncertainWord"
						>
							Next Uncertain ({{ uncertainWordCount }})
						</button>
						<button
							v-if="grammarIssueCount > 0"
							type="button"
							class="rounded border border-sky-500/50 bg-sky-500/15 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
							title="Jump to next line with a grammar or sense issue"
							@click="jumpToNextGrammarIssue"
						>
							Grammar ({{ grammarIssueCount }})
						</button>
						<button
							v-if="overlapInfo.count > 0"
							type="button"
							class="rounded border border-red-500/70 bg-red-500/20 px-2 py-1 text-[11px] font-semibold text-red-200 hover:bg-red-500/35"
							title="Jump to overlapping timestamps"
							@click="jumpToNextOverlap"
						>
							Overlaps ({{ overlapInfo.count }})
						</button>
						<button
							v-if="overlapInfo.count > 0"
							type="button"
							class="rounded border border-emerald-500/60 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
							title="Automatically fix overlapping timestamps"
							@click="resolveOverlaps"
						>
							Auto-Resolve
						</button>
						<span class="mx-1 text-flixer-border">|</span>
						<span class="text-flixer-muted">Shift all:</span>
						<button type="button" class="rounded border border-flixer-border px-2 py-1 text-[11px] hover:bg-white/10" @click="shiftAllTimestamps(-500)">-0.5s</button>
						<button type="button" class="rounded border border-flixer-border px-2 py-1 text-[11px] hover:bg-white/10" @click="shiftAllTimestamps(-100)">-0.1s</button>
						<button type="button" class="rounded border border-flixer-border px-2 py-1 text-[11px] hover:bg-white/10" @click="shiftAllTimestamps(100)">+0.1s</button>
						<button type="button" class="rounded border border-flixer-border px-2 py-1 text-[11px] hover:bg-white/10" @click="shiftAllTimestamps(500)">+0.5s</button>
						<button type="button" class="ml-1 rounded border border-red-500/40 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/15" @click="clearAllTimestamps">Clear all</button>
					</div>

					<div class="flex flex-wrap items-center gap-4">
						<div class="inline-flex items-center gap-1.5 text-[11px]" title="Compensates for human reaction time when pressing Enter by stamping slightly earlier">
							<span class="text-flixer-muted">Enter offset:</span>
							<select
								v-model="markerOffsetMode"
								class="rounded border border-flixer-border bg-flixer-surface px-1.5 py-0.5 text-[11px] text-white focus:border-flixer-accent focus:outline-none"
							>
								<option value="auto">Auto (-{{ currentAutoLeadPreviewMs }}ms)</option>
								<option value="manual">Custom</option>
							</select>
							<template v-if="markerOffsetMode === 'manual'">
								<input
									v-model.number="markerManualOffsetMs"
									type="number"
									min="0"
									max="1000"
									step="10"
									class="w-16 rounded border border-flixer-border bg-flixer-surface px-1.5 py-0.5 text-[11px] text-white focus:border-flixer-accent focus:outline-none"
								/>
								<span class="text-flixer-muted">ms</span>
							</template>
						</div>
						<label v-if="overlapInfo.count > 0" class="inline-flex cursor-pointer items-center gap-1.5 text-red-200" title="Pause playback when reaching an overlapping timestamp">
							<input v-model="pauseOnOverlap" type="checkbox" class="accent-red-400" />
							Pause on overlap
						</label>
						<label class="inline-flex cursor-pointer items-center gap-1.5 text-flixer-text" title="1st Enter marks start, 2nd Enter marks end & advances">
							<input v-model="twoStepLineSync" type="checkbox" class="accent-flixer-accent" @change="syncPhase = 'start'" />
							Start &amp; End sync
						</label>
						<label class="inline-flex cursor-pointer items-center gap-1.5 text-flixer-muted">
							<input v-model="autoFollowPlayback" type="checkbox" class="accent-flixer-accent" />
							Follow playback
						</label>
					</div>
				</div>

				<div v-if="activeLineGrammarIssues.length > 0" class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/50 bg-sky-500/10 px-3 py-1.5 text-xs">
					<div class="flex flex-wrap items-center gap-2">
						<span class="font-semibold text-sky-200">Grammar check:</span>
						<span class="text-sky-100">{{ activeLineGrammarIssues[0].message }}</span>
					</div>
					<button
						v-if="activeLineGrammarIssues[0].fixedLine"
						type="button"
						class="rounded border border-sky-400/60 bg-sky-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-sky-500/35"
						@click="applyGrammarFix(activeIndex, activeLineGrammarIssues[0].fixedLine!)"
					>
						Fix: "{{ activeLineGrammarIssues[0].fixedLine }}"
					</button>
				</div>

				<div v-if="lines.length === 0" class="my-6 flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-flixer-border p-8 text-center text-sm text-flixer-muted">
					<p>No lyrics loaded yet for this track.</p>
					<Button type="button" class="inline-flex h-8 items-center justify-center rounded border-0 bg-flixer-primary px-3 text-xs font-semibold text-white" @click="switchMode('raw')">
						Paste or Write Lyrics
					</Button>
				</div>

				<ul v-else class="mt-3 min-h-48 flex-1 space-y-1.5 overflow-y-auto py-8 pr-1">
					<li
						v-for="(line, index) in lines"
						:key="line.uid"
						:ref="(el) => setLineRef(index, el)"
						class="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition"
						:class="[
							overlapInfo.lineIndices.has(index)
								? 'border-red-500 bg-red-500/20 ring-1 ring-red-500'
								: index === activeIndex
									? 'border-flixer-accent bg-flixer-primary/15'
									: index === playingLineIndex
										? 'border-emerald-500/50 bg-emerald-500/10'
										: 'border-flixer-border/60 bg-flixer-background/50 hover:border-flixer-border',
						]"
						@click="!isNonSyncableLine(line) && selectLine(index)"
					>
						<span class="w-6 shrink-0 text-right font-mono text-[11px] text-flixer-muted">{{ index + 1 }}</span>

						<template v-if="isNonSyncableLine(line)">
							<span class="w-20 shrink-0 rounded border border-flixer-border/40 bg-flixer-surface/40 px-2 py-1 text-center text-[10px] font-semibold uppercase tracking-wide text-flixer-muted">
								{{ isSectionHeaderText(line.text) ? "Section" : "Blank" }}
							</span>
						</template>
						<template v-else>
						<button
							type="button"
							class="w-20 shrink-0 rounded border px-2 py-1 font-mono text-xs transition"
							:class="[
								index === activeIndex && twoStepLineSync && syncPhase === 'start'
									? 'ring-2 ring-flixer-accent'
									: '',
								line.timeMs !== null
									? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
									: 'border-flixer-border/70 bg-flixer-surface text-flixer-muted hover:text-white',
							]"
							:title="line.timeMs !== null ? 'Click to jump audio to line start' : 'Click to stamp start time'"
							@click.stop="line.timeMs !== null ? seekToMs(line.timeMs) : stampLine(index, false)"
						>
							{{ formatTimeMs(line.timeMs) }}
						</button>

						<button
							v-if="twoStepLineSync || line.endMs !== null"
							type="button"
							class="w-20 shrink-0 rounded border px-2 py-1 font-mono text-xs transition"
							:class="[
								index === activeIndex && twoStepLineSync && syncPhase === 'end'
									? 'ring-2 ring-amber-400'
									: '',
								line.endMs !== null
									? 'border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
									: 'border-flixer-border/50 bg-flixer-surface/60 text-flixer-muted hover:text-white',
							]"
							:title="line.endMs !== null ? 'Click to jump audio to line end' : 'Click to stamp end time'"
							@click.stop="line.endMs !== null ? seekToMs(line.endMs) : stampLineEnd(index)"
						>
							{{ formatTimeMs(line.endMs) }}
						</button>
						</template>

						<input
							v-model="line.text"
							type="text"
							spellcheck="true"
							placeholder="(instrumental / blank line)"
							class="min-w-0 flex-1 rounded border border-transparent bg-transparent px-2 py-1 text-sm text-white focus:border-flixer-border focus:bg-flixer-background focus:outline-none"
							@focus="selectLine(index)"
							@input="onLineTextInput(line)"
						/>

						<div class="flex shrink-0 items-center gap-1">
							<button type="button" class="rounded border border-flixer-border/70 px-1.5 py-1 text-[11px] text-flixer-muted hover:bg-white/10 hover:text-white" title="-0.1s start" @click.stop="nudgeLine(index, -100)">-0.1</button>
							<button type="button" class="rounded border border-flixer-border/70 px-1.5 py-1 text-[11px] text-flixer-muted hover:bg-white/10 hover:text-white" title="+0.1s start" @click.stop="nudgeLine(index, 100)">+0.1</button>
							<button type="button" class="rounded border border-flixer-border/70 px-2 py-1 text-[11px] font-semibold text-flixer-accent hover:bg-flixer-primary/20" title="Set start to current time" @click.stop="stampLine(index, false)">Set</button>
							<button v-if="line.endMs !== null" type="button" class="rounded border border-flixer-border/70 px-1.5 py-1 text-[11px] text-amber-300 hover:bg-amber-500/15" title="Clear end time" @click.stop="clearLineEnd(index)">End×</button>
							<button type="button" class="rounded border border-flixer-border/70 p-1 text-flixer-muted hover:bg-white/10 hover:text-white" title="Clear timestamps" @click.stop="clearLineTime(index)">
								<Icon icon="lucide:eraser" class="size-3.5" />
							</button>
							<button type="button" class="rounded border border-flixer-border/70 p-1 text-flixer-muted hover:bg-white/10 hover:text-white" title="Insert line above" @click.stop="insertLineBefore(index)">
								<Icon icon="lucide:arrow-up-to-line" class="size-3.5" />
							</button>
							<button type="button" class="rounded border border-flixer-border/70 p-1 text-flixer-muted hover:bg-white/10 hover:text-white" title="Insert line below" @click.stop="insertLineAfter(index)">
								<Icon icon="lucide:plus" class="size-3.5" />
							</button>
							<button type="button" class="rounded border border-flixer-border/70 p-1 text-flixer-muted hover:bg-red-500/15 hover:text-red-300" title="Delete line" @click.stop="removeLine(index)">
								<Icon icon="lucide:trash-2" class="size-3.5" />
							</button>
						</div>
					</li>
				</ul>
			</template>

			<!-- Word Sync Mode -->
			<template v-else-if="mode === 'word'">
				<div class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-flixer-border/60 bg-flixer-background/40 px-3 py-2 text-xs">
					<div class="flex flex-wrap items-center gap-1.5">
						<Button
							type="button"
							class="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded border-0 bg-flixer-primary px-3 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50"
							:disabled="!currentSelectedWord"
							@click="!playing && streamUrl ? togglePlay() : stampActiveWord(true)"
						>
							<Icon icon="lucide:sparkles" class="size-3.5 shrink-0" />
							<span>{{ !playing && streamUrl ? "Play (Space)" : "Stamp Word (Enter)" }}</span>
						</Button>
						<Button
							v-if="companions.ai"
							type="button"
							class="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded border border-flixer-accent/50 bg-flixer-primary/20 px-2.5 text-xs font-semibold text-white hover:bg-flixer-primary/35 disabled:opacity-50"
							:disabled="autoSyncing || splittingStems"
							@click="requestAutoSync('word')"
						>
							<Icon icon="lucide:wand-sparkles" class="size-3.5 shrink-0" />
							<span>{{ autoSyncing ? "Predicting…" : "Auto-Sync Words (AI)" }}</span>
						</Button>
						<button
							v-if="preAiSnapshot"
							type="button"
							class="rounded border border-amber-500/40 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/15"
							@click="revertAiSync"
						>
							Revert AI
						</button>
						<span class="rounded bg-white/10 px-2 py-1 font-mono text-[11px] text-flixer-text">
							{{ wordSyncedCount }}/{{ totalWordsCount }} words
						</span>
						<button
							v-if="uncertainWordCount > 0"
							type="button"
							class="rounded border border-amber-500/50 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
							@click="jumpToNextUncertainWord"
						>
							Next Uncertain ({{ uncertainWordCount }})
						</button>
						<button
							v-if="grammarIssueCount > 0"
							type="button"
							class="rounded border border-sky-500/50 bg-sky-500/15 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
							title="Jump to next line with a grammar or sense issue"
							@click="jumpToNextGrammarIssue"
						>
							Grammar ({{ grammarIssueCount }})
						</button>
						<button
							v-if="overlapInfo.count > 0"
							type="button"
							class="rounded border border-red-500/70 bg-red-500/20 px-2 py-1 text-[11px] font-semibold text-red-200 hover:bg-red-500/35"
							title="Jump to overlapping timestamps"
							@click="jumpToNextOverlap"
						>
							Overlaps ({{ overlapInfo.count }})
						</button>
						<button
							v-if="overlapInfo.count > 0"
							type="button"
							class="rounded border border-emerald-500/60 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
							title="Automatically fix overlapping timestamps"
							@click="resolveOverlaps"
						>
							Auto-Resolve
						</button>
						<span class="mx-1 text-flixer-border">|</span>
						<button type="button" class="rounded border border-flixer-border px-2 py-1 text-[11px] hover:bg-white/10 disabled:opacity-40" :disabled="!currentSelectedWord" @click="nudgeSelectedWord(-100)">-0.1s</button>
						<button type="button" class="rounded border border-flixer-border px-2 py-1 text-[11px] hover:bg-white/10 disabled:opacity-40" :disabled="!currentSelectedWord" @click="nudgeSelectedWord(-50)">-0.05s</button>
						<button type="button" class="rounded border border-flixer-border px-2 py-1 text-[11px] hover:bg-white/10 disabled:opacity-40" :disabled="!currentSelectedWord" @click="nudgeSelectedWord(50)">+0.05s</button>
						<button type="button" class="rounded border border-flixer-border px-2 py-1 text-[11px] hover:bg-white/10 disabled:opacity-40" :disabled="!currentSelectedWord" @click="nudgeSelectedWord(100)">+0.1s</button>
						<button type="button" class="rounded border border-flixer-border px-2 py-1 text-[11px] text-amber-300 hover:bg-amber-500/15 disabled:opacity-40" :disabled="!currentSelectedWord" @click="clearSelectedWord">Clear word</button>
						<button type="button" class="ml-1 rounded border border-red-500/40 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/15" @click="clearAllTimestamps">Clear all</button>
					</div>

					<div class="flex flex-wrap items-center gap-4">
						<div class="inline-flex items-center gap-1.5 text-[11px]" title="Compensates for human reaction time when pressing Enter by stamping slightly earlier">
							<span class="text-flixer-muted">Enter offset:</span>
							<select
								v-model="markerOffsetMode"
								class="rounded border border-flixer-border bg-flixer-surface px-1.5 py-0.5 text-[11px] text-white focus:border-flixer-accent focus:outline-none"
							>
								<option value="auto">Auto (-{{ currentAutoLeadPreviewMs }}ms)</option>
								<option value="manual">Custom</option>
							</select>
							<template v-if="markerOffsetMode === 'manual'">
								<input
									v-model.number="markerManualOffsetMs"
									type="number"
									min="0"
									max="1000"
									step="10"
									class="w-16 rounded border border-flixer-border bg-flixer-surface px-1.5 py-0.5 text-[11px] text-white focus:border-flixer-accent focus:outline-none"
								/>
								<span class="text-flixer-muted">ms</span>
							</template>
						</div>
						<label v-if="overlapInfo.count > 0" class="inline-flex cursor-pointer items-center gap-1.5 text-red-200" title="Pause playback when reaching an overlapping word">
							<input v-model="pauseOnOverlap" type="checkbox" class="accent-red-400" />
							Pause on overlap
						</label>
						<label v-if="uncertainWordCount > 0" class="inline-flex cursor-pointer items-center gap-1.5 text-amber-200" title="Pause playback when reaching an AI uncertain word and resume once chosen">
							<input v-model="pauseOnUncertainWord" type="checkbox" class="accent-amber-400" />
							Pause on uncertain
						</label>
						<label class="inline-flex cursor-pointer items-center gap-1.5 text-flixer-muted">
							<input v-model="autoFollowPlayback" type="checkbox" class="accent-flixer-accent" />
							Follow playback
						</label>
					</div>
				</div>

				<div v-if="activeLine && !isSectionHeaderText(activeLine.text)" class="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-flixer-border/60 bg-flixer-background/60 px-3 py-1.5 text-xs">
					<span class="shrink-0 font-medium text-flixer-muted">Sentence:</span>
					<input
						v-model="activeLine.text"
						type="text"
						spellcheck="true"
						placeholder="Full line text (spell & grammar checked)"
						class="min-w-48 flex-1 rounded border border-flixer-border bg-flixer-surface px-2 py-1 text-xs text-white focus:border-flixer-accent focus:outline-none"
						@input="onLineTextInput(activeLine)"
						@keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
					/>
					<template v-if="currentSelectedWord">
						<span class="shrink-0 font-medium text-flixer-muted">Word:</span>
						<input
							v-model="currentSelectedWord.text"
							type="text"
							spellcheck="true"
							placeholder="Word text"
							class="w-32 rounded border border-flixer-border bg-flixer-surface px-2 py-1 text-xs text-white focus:border-flixer-accent focus:outline-none"
							@input="onSelectedWordTextInput"
							@blur="splitMultiWordChip(activeIndex, activeWordIndex)"
							@keydown.enter.prevent="splitMultiWordChip(activeIndex, activeWordIndex); ($event.target as HTMLInputElement).blur()"
						/>
						<div class="flex flex-wrap items-center gap-1">
							<button v-if="currentSelectedWord.text.trim().includes(' ')" type="button" class="rounded border border-flixer-accent/60 bg-flixer-primary/25 px-2 py-1 text-[11px] font-semibold text-white hover:bg-flixer-primary/40" title="Split into separate word chips with estimated timings" @click="splitMultiWordChip(activeIndex, activeWordIndex)">Split</button>
							<button type="button" class="rounded border border-flixer-border px-2 py-1 text-[11px] text-flixer-text hover:bg-white/10" title="Move word left" @click="moveSelectedWord(-1)">← Move</button>
							<button type="button" class="rounded border border-flixer-border px-2 py-1 text-[11px] text-flixer-text hover:bg-white/10" title="Move word right" @click="moveSelectedWord(1)">Move →</button>
							<button type="button" class="rounded border border-flixer-border px-2 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/15" title="Insert word after selected" @click="addWordAfterSelected">+ Word</button>
							<button type="button" class="rounded border border-red-500/40 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/15" title="Delete selected word" @click="removeSelectedWord">Del</button>
						</div>
					</template>
				</div>

				<div v-if="activeLineGrammarIssues.length > 0" class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/50 bg-sky-500/10 px-3 py-1.5 text-xs">
					<div class="flex flex-wrap items-center gap-2">
						<span class="font-semibold text-sky-200">Grammar check:</span>
						<span class="text-sky-100">{{ activeLineGrammarIssues[0].message }}</span>
					</div>
					<button
						v-if="activeLineGrammarIssues[0].fixedLine"
						type="button"
						class="rounded border border-sky-400/60 bg-sky-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-sky-500/35"
						@click="applyGrammarFix(activeIndex, activeLineGrammarIssues[0].fixedLine!)"
					>
						Fix: "{{ activeLineGrammarIssues[0].fixedLine }}"
					</button>
				</div>

				<div v-if="focusedWordTarget" class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-400/60 bg-cyan-500/15 px-3 py-1.5 text-xs">
					<span class="font-medium text-cyan-100">
						Word Focus Mode: <strong class="text-white">"{{ focusedWordTarget.text }}"</strong> ({{ formatTimeMs(focusedWordTarget.timeMs) }}) — drag the scrub bar above to adjust start time
					</span>
					<button type="button" class="rounded border border-cyan-400/60 bg-cyan-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-cyan-500/35" @click="exitWordFocusMode">
						Exit Focus
					</button>
				</div>

				<div v-if="currentSelectedWord?.alternatives && currentSelectedWord.alternatives.length > 1" class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs">
					<div class="flex items-center gap-2">
						<span class="font-medium text-amber-200">AI word possibility — choose the correct word:</span>
						<button
							type="button"
							class="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-500/35 disabled:opacity-40"
							:disabled="!streamUrl"
							title="Preview this word in the song"
							@click="previewSelectedWord"
						>
							<Icon icon="lucide:play" class="size-3" />
							Preview
						</button>
					</div>
					<div class="flex flex-wrap items-center gap-1.5">
						<button
							v-for="(alt, aIdx) in currentSelectedWord.alternatives"
							:key="alt"
							type="button"
							class="rounded border px-2.5 py-1 text-xs font-semibold transition"
							:class="alt === currentSelectedWord.text
								? 'border-flixer-accent bg-flixer-primary/30 text-white'
								: 'border-amber-400/50 bg-flixer-surface text-amber-100 hover:bg-amber-500/20'"
							@click="chooseWordAlternative(alt)"
						>
							{{ aIdx === 0 ? `Keep "${alt}"` : `Use AI "${alt}"` }}
						</button>
					</div>
				</div>

				<div v-if="lines.length === 0" class="my-6 flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-flixer-border p-8 text-center text-sm text-flixer-muted">
					<p>No lyrics loaded yet for this track.</p>
					<Button type="button" class="inline-flex h-8 items-center justify-center rounded border-0 bg-flixer-primary px-3 text-xs font-semibold text-white" @click="switchMode('raw')">
						Paste or Write Lyrics
					</Button>
				</div>

				<ul v-else class="mt-3 min-h-48 flex-1 space-y-2 overflow-y-auto py-8 pr-1">
					<li
						v-for="(line, lIdx) in lines"
						:key="line.uid"
						:ref="(el) => setLineRef(lIdx, el)"
						class="cursor-pointer rounded-lg border px-3 py-2 transition"
						:class="overlapInfo.lineIndices.has(lIdx)
							? 'border-red-500/80 bg-red-500/10'
							: lIdx === activeIndex
								? 'border-flixer-accent/70 bg-flixer-primary/10'
								: lIdx === playingLineIndex
									? 'border-emerald-500/40 bg-emerald-500/5'
									: 'border-flixer-border/60 bg-flixer-background/50 hover:border-flixer-border'"
						@click="clickWordSyncLine(lIdx)"
					>
						<div class="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-flixer-muted">
							<div class="flex items-center gap-2">
								<span class="font-mono">Line {{ lIdx + 1 }}</span>
								<button
									v-if="line.timeMs !== null"
									type="button"
									class="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200 hover:bg-emerald-500/20"
									@click="seekToMs(line.timeMs)"
								>
									{{ formatTimeMs(line.timeMs) }}
								</button>
							</div>
							<button
								v-if="line.words.some((w) => w.timeMs !== null)"
								type="button"
								class="text-[10px] text-flixer-muted hover:text-red-300"
								@click="clearLineWords(lIdx)"
							>
								Clear line words
							</button>
						</div>

						<div v-if="isSectionHeaderText(line.text)" class="text-xs font-semibold uppercase tracking-wide text-flixer-accent">
							{{ line.text }}
						</div>
						<div v-else-if="line.words.length === 0" class="text-xs italic text-flixer-muted">
							(empty / instrumental line)
						</div>
						<div v-else class="flex flex-wrap gap-1.5">
							<button
								v-for="(word, wIdx) in line.words"
								:key="word.uid"
								type="button"
								draggable="true"
								class="inline-flex flex-col items-center rounded-md border px-2.5 py-1 text-left transition"
								:class="[
									focusedWord?.lineIdx === lIdx && focusedWord?.wordIdx === wIdx
										? 'border-cyan-400 bg-cyan-500/25 text-white ring-2 ring-cyan-400'
										: overlapInfo.wordKeys.has(`${lIdx}:${wIdx}`)
											? 'border-red-500 bg-red-500/25 text-red-100 ring-2 ring-red-500'
											: lIdx === activeIndex && wIdx === activeWordIndex
												? 'border-flixer-accent bg-flixer-primary/30 text-white ring-2 ring-flixer-accent'
												: playingWordKey === `${lIdx}:${wIdx}`
													? 'border-emerald-400 bg-emerald-500/25 text-white'
													: (word.alternatives?.length ?? 0) > 1
														? 'border-amber-400/70 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25'
														: word.timeMs !== null
															? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100 hover:bg-emerald-500/20'
															: 'border-flixer-border/70 bg-flixer-surface text-flixer-text hover:border-flixer-border hover:text-white',
								]"
								@dragstart="onWordDragStart(lIdx, wIdx, $event)"
								@dragover.prevent
								@drop.stop="onWordDrop(lIdx, wIdx)"
								@dragend="dragWordOrigin = null"
								@click.stop="selectWord(lIdx, wIdx)"
								@dblclick.stop="enterWordFocusMode(lIdx, wIdx)"
							>
								<span class="flex items-center gap-1 text-sm font-medium leading-tight">
									{{ word.text }}
									<span v-if="(word.alternatives?.length ?? 0) > 1" class="rounded bg-amber-500/30 px-1 text-[9px] font-bold text-amber-200" title="AI heard a different word — click to choose">?</span>
								</span>
								<span class="mt-0.5 font-mono text-[10px] leading-none" :class="word.timeMs !== null ? 'text-emerald-300' : 'text-flixer-muted'">
									{{ formatTimeMs(word.timeMs) }}
								</span>
							</button>
						</div>
					</li>
				</ul>
			</template>

			<!-- Raw / Paste Mode -->
			<template v-else>
				<div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
					<p class="text-flixer-muted">Paste plain lyrics (one line per line) or raw LRC / ELRC text below, then switch to Line Sync or Word Sync.</p>
					<div class="flex items-center gap-2">
						<button type="button" class="rounded border border-flixer-border px-2.5 py-1 text-xs text-flixer-text hover:bg-white/10" @click="stripTimestampsInRaw">
							Strip Timestamps
						</button>
						<Button type="button" class="inline-flex h-7 items-center justify-center rounded border-0 bg-flixer-primary px-3 text-xs font-semibold text-white" @click="applyRawToSync">
							Use in Sync Editor →
						</Button>
					</div>
				</div>
				<textarea
					v-model="rawText"
					rows="14"
					spellcheck="true"
					placeholder="[00:12.34]First line of lyrics&#10;[00:16.80]Second line of lyrics"
					class="mt-2 min-h-56 flex-1 rounded-lg border border-flixer-border bg-flixer-background p-3 font-mono text-xs leading-relaxed text-white focus:border-flixer-accent focus:outline-none"
				/>
			</template>

			<div v-if="showContributePrompt" class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-flixer-accent/60 bg-flixer-primary/15 px-4 py-3 text-xs">
				<span class="font-medium text-white">Contribute these lyrics to FlixerDB as well?</span>
				<div class="flex flex-wrap items-center gap-2">
					<Button type="button" class="inline-flex h-8 items-center justify-center rounded border border-flixer-border bg-flixer-background px-3 text-xs font-semibold text-flixer-text hover:bg-white/10" @click="showContributePrompt = false">
						Cancel
					</Button>
					<Button type="button" class="inline-flex h-8 items-center justify-center rounded border border-flixer-border bg-flixer-surface px-3 text-xs font-semibold text-white hover:bg-white/15" :disabled="saving" @click="performSave(false)">
						Save Locally Only
					</Button>
					<Button type="button" class="inline-flex h-8 items-center justify-center rounded border-0 bg-flixer-primary px-3 text-xs font-semibold text-white hover:brightness-110" :disabled="saving" @click="performSave(true)">
						Save &amp; Contribute to FlixerDB
					</Button>
				</div>
			</div>

			<footer class="mt-4 flex items-center justify-between gap-3 border-t border-flixer-border/70 pt-3">
				<div class="text-xs text-flixer-muted">
					<template v-if="mode === 'word'">
						Shortcuts: <span class="text-white">Enter</span> stamp word &amp; next · <span class="text-white">Space</span> play/pause · <span class="text-white">←/→</span> word · <span class="text-white">↑/↓</span> line · <span class="text-white">Backspace</span> undo
					</template>
					<template v-else>
						Shortcuts: <span class="text-white">Enter</span> {{ twoStepLineSync ? "start / end & next" : "stamp & next" }} · <span class="text-white">Space</span> play/pause · <span class="text-white">↑/↓</span> line · <span class="text-white">←/→</span> ±2s · <span class="text-white">Backspace</span> undo
					</template>
				</div>
				<div class="flex items-center gap-2">
					<Button type="button" class="inline-flex h-9 items-center justify-center rounded border border-flixer-border bg-flixer-background px-4 text-xs font-semibold text-flixer-text hover:bg-white/10" @click="close()">
						Cancel
					</Button>
					<Button
						type="button"
						class="inline-flex h-9 items-center justify-center rounded border-0 bg-flixer-primary px-4 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50"
						:disabled="saving || loading || overlapInfo.count > 0"
						:title="overlapInfo.count > 0 ? 'Resolve overlapping timestamps before saving' : undefined"
						@click="handleSave"
					>
						{{ saving ? "Saving…" : overlapInfo.count > 0 ? `Resolve ${overlapInfo.count} Overlap(s)` : "Save Lyrics" }}
					</Button>
				</div>
			</footer>
		</ModalContent>
	</ModalRoot>
</template>
