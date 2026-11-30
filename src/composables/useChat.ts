import { storeToRefs } from "pinia";
import { computed } from "vue";
import type { ChatConversation } from "../api";
import {
	getChatAudioContext,
	playChime,
	unlockAudio,
	useChatStore,
	type ChatCallError,
	type ChatCallSignal,
	type ChatEvent,
	type PresenceStatus,
} from "../stores/chat";
import { ensurePinia } from "../stores/pinia";

export { getChatAudioContext, playChime, unlockAudio, type ChatCallError, type ChatCallSignal, type ChatEvent, type PresenceStatus };

export async function refreshChatFeatureEnabled(force = false): Promise<boolean> {
	return useChatStore(ensurePinia()).refreshChatFeatureEnabled(force);
}

export function useChatFeature() {
	const store = useChatStore(ensurePinia());
	const { chatEnabled } = storeToRefs(store);
	return {
		chatEnabled,
		refresh: store.refreshChatFeatureEnabled,
		set: store.setChatFeatureEnabled,
	};
}

/** Conversation currently open and visible in the chat page; its messages don't alert. */
export const viewingChat = computed<string | null>({
	get: () => useChatStore(ensurePinia()).viewingChat,
	set: (value) => {
		useChatStore(ensurePinia()).viewingChat = value;
	},
});

/** Subscribes to realtime chat events; returns an unsubscribe function. */
export function onChatEvent(handler: (event: ChatEvent) => void): () => void {
	return useChatStore(ensurePinia()).onChatEvent(handler);
}

/** Subscribes to relayed call signalling; returns an unsubscribe function. */
export function onChatCallEvent(handler: (event: ChatCallSignal | ChatCallError) => void): () => void {
	return useChatStore(ensurePinia()).onChatCallEvent(handler);
}

/** Ensures the realtime chat socket is open and authenticated, waiting up to `timeoutMs` if still connecting. */
export function waitForChatSocket(timeoutMs = 3000): Promise<boolean> {
	return useChatStore(ensurePinia()).waitForChatSocket(timeoutMs);
}

export function isChatSocketOpen(): boolean {
	return useChatStore(ensurePinia()).isChatSocketOpen();
}

export function emitChatCallSignals(signals: ChatCallSignal[]): void {
	useChatStore(ensurePinia()).emitChatCallSignals(signals);
}

export function sendChatCallSignal(conversationId: string, callId: string, payload: string): boolean {
	return useChatStore(ensurePinia()).sendChatCallSignal(conversationId, callId, payload);
}

export function sendChatCallSignalAsync(conversationId: string, callId: string, payload: string): Promise<boolean> {
	return useChatStore(ensurePinia()).sendChatCallSignalAsync(conversationId, callId, payload);
}

/** Plays the incoming message chime once per message ID when allowed by the user's notification preferences. */
export function maybeChimeForMessage(message: { id: string; kind?: string; sender?: { username?: string | null } | null }, isWatchingOpenChat: boolean): void {
	useChatStore(ensurePinia()).maybeChimeForMessage(message, isWatchingOpenChat);
}

/** The title shown for a conversation: the group name, or the other person in a direct chat. */
export function conversationTitle(conversation: ChatConversation, selfUsername: string | undefined): string {
	if (conversation.kind === "group") return conversation.name ?? "";
	const other = conversation.members.find((member) => member.username !== selfUsername) ?? conversation.members[0];
	return other?.displayName ?? "";
}

/** Returns the live presence status for a username (`online` = green, `away` = yellow, `offline` = red). */
export function getUserPresence(username?: string | null): PresenceStatus {
	return useChatStore(ensurePinia()).getUserPresence(username);
}

/** Maps a user presence status to its indicator dot color class. */
export function presenceDotClass(status: PresenceStatus): string {
	if (status === "online") return "bg-emerald-400";
	if (status === "away") return "bg-amber-400";
	return "bg-red-500";
}

/** Shared unread badge state. The socket stays open while at least one component uses it. */
export function useChatUnread() {
	const store = useChatStore(ensurePinia());
	const { unread } = storeToRefs(store);
	return {
		unread,
		start: store.start,
		stop: store.stop,
		refresh: store.refresh,
		set: store.set,
		ensureConnected: store.ensureConnected,
	};
}
