import { defineStore } from "pinia";
import { computed, ref } from "vue";
import {
	getChatConversation,
	getChatConversations,
	getChatMessages,
	markChatRead,
	sendChatMessage,
	startDirectChat,
	type ChatConversation,
	type ChatMessage,
	type ChatMessageWithSequence,
} from "../api";
import { decryptChatMessages, sendEncryptedChatMessage } from "../composables/chatMlsClient";
import { notify } from "../composables/notify";
import { conversationTitle } from "../composables/useChat";
import { describeRequestError } from "../composables/useProfile";
import router from "../router";
import { catchError } from "../utils/catchError";
import { runOptimistic } from "../utils/optimistic";
import { useChatStore } from "./chat";
import { useNotificationPreferencesStore } from "./notificationPreferences";
import { registerSessionReset } from "./pinia";
import { useProfileStore } from "./profile";

const STORAGE_CONVERSATION_KEY = "flixer_floating_user_chat_id";
const STORAGE_MINIMIZED_KEY = "flixer_floating_user_chat_minimized";

function isMobileViewport(): boolean {
	return typeof window !== "undefined" && window.innerWidth < 1024;
}

function writeStorage(key: string, value: string | null) {
	if (typeof window === "undefined") return;
	try {
		if (value === null) window.localStorage.removeItem(key);
		else window.localStorage.setItem(key, value);
	} catch {
		// Ignore storage quota or private browsing errors
	}
}

function readStorage(key: string): string | null {
	if (typeof window === "undefined") return null;
	try {
		return window.localStorage.getItem(key);
	} catch {
		return null;
	}
}

export type FloatingChatItem = ChatMessageWithSequence & { renderKey?: string };

/** Shared floating user chat widget state. */
export const useFloatingUserChatStore = defineStore("floatingUserChat", () => {
	const profileStore = useProfileStore();
	const chatStore = useChatStore();
	const notificationPrefsStore = useNotificationPreferencesStore();

	const isOpen = ref(false);
	const isMinimized = ref(false);
	const conversation = ref<ChatConversation | null>(null);
	const messages = ref<FloatingChatItem[]>([]);
	const draft = ref("");
	const isLoading = ref(false);
	const loadingEarlier = ref(false);
	const hasMore = ref(false);
	const isSending = ref(false);
	const error = ref("");
	const unreadCount = ref(0);
	const toastedMessageIds = new Set<string>();
	let eventUnsubscribe: (() => void) | null = null;
	let restored = false;

	const title = computed(() => (conversation.value ? conversationTitle(conversation.value, profileStore.profile?.username) : "Messages"));

	async function showIncomingMessageToast(conversationId: string, msg: ChatMessage): Promise<void> {
		if (msg.kind !== "text") return;
		if (toastedMessageIds.has(msg.id)) return;
		if (!notificationPrefsStore.preferences.chatToasts) return;
		toastedMessageIds.add(msg.id);
		if (toastedMessageIds.size > 500) {
			const oldest = toastedMessageIds.values().next().value;
			if (oldest) toastedMessageIds.delete(oldest);
		}
		const who = msg.sender?.displayName || msg.sender?.username || "New message";
		let preview = "Sent you a message";
		if ((msg as ChatMessage & { encrypted?: boolean }).encrypted !== true) {
			preview = msg.body;
		} else if (profileStore.profile?.id) {
			try {
				const dec = await decryptChatMessages(profileStore.profile.id, conversationId, [msg], false, false);
				const text = dec.messages.get(msg.id);
				if (text) preview = text;
			} catch {
				// Keep safe fallback preview
			}
		}
		notify.message(`${who}: ${preview}`, {
			onClick: () => {
				if (isMobileViewport()) {
					void router.push({ name: "chat", params: { id: conversationId } });
					return;
				}
				void openConversation(conversationId, false);
			},
		});
	}

	async function resolveMessages(conv: ChatConversation, raw: ChatMessageWithSequence[]): Promise<ChatMessageWithSequence[]> {
		if (!raw.some((m) => m.encrypted === true)) return raw;
		if (!profileStore.profile?.id) await profileStore.load();
		const userId = profileStore.profile?.id;
		if (!userId) {
			return raw.map((m) => (m.encrypted === true ? { ...m, body: "Encrypted message unavailable on this device." } : m));
		}
		try {
			const result = await decryptChatMessages(userId, conv.id, raw);
			return raw.map((m) => {
				if (m.encrypted !== true) return m;
				const plaintext = result.messages.get(m.id);
				if (plaintext !== undefined) return { ...m, body: plaintext };
				return { ...m, body: "Encrypted message unavailable on this device." };
			});
		} catch (err) {
			console.error("[floating chat] failed to decrypt messages", err);
			return raw.map((m) => (m.encrypted === true ? { ...m, body: "Encrypted message unavailable on this device." } : m));
		}
	}

	async function openConversation(conversationId: string, minimized = false, markRead = true) {
		if (isMobileViewport()) return;
		error.value = "";
		isOpen.value = true;
		isMinimized.value = minimized;
		isLoading.value = true;
		if (markRead && !minimized) unreadCount.value = 0;
		writeStorage(STORAGE_CONVERSATION_KEY, conversationId);
		writeStorage(STORAGE_MINIMIZED_KEY, minimized ? "1" : "0");

		try {
			const [convErr, conv] = await catchError(getChatConversation(conversationId));
			if (convErr || !conv) {
				error.value = convErr ? describeRequestError(convErr) : "Unable to load conversation.";
				return;
			}
			conversation.value = conv;
			const [msgErr, msgRes] = await catchError(getChatMessages(conversationId, { limit: 20 }));
			if (msgErr || !msgRes) {
				error.value = msgErr ? describeRequestError(msgErr) : "Unable to load messages.";
				return;
			}
			messages.value = await resolveMessages(conv, msgRes.messages);
			hasMore.value = msgRes.hasMore;
			if (markRead && !minimized) {
				await catchError(markChatRead(conversationId));
				void chatStore.refresh();
			}
		} finally {
			isLoading.value = false;
		}
	}

	async function loadEarlier() {
		const conv = conversation.value;
		const first = messages.value[0];
		if (!conv || !first || !hasMore.value || loadingEarlier.value) return;
		loadingEarlier.value = true;
		try {
			const [msgErr, msgRes] = await catchError(getChatMessages(conv.id, { beforeSequence: first.sequence, limit: 20 }));
			if (msgErr || !msgRes) return;
			const resolved = await resolveMessages(conv, msgRes.messages);
			const seen = new Set(messages.value.map((m) => m.id));
			const older = resolved.filter((m) => !seen.has(m.id));
			messages.value = [...older, ...messages.value];
			hasMore.value = msgRes.hasMore;
		} finally {
			loadingEarlier.value = false;
		}
	}

	async function startDirectWith(username: string) {
		const [err, conv] = await catchError(startDirectChat(username));
		if (err || !conv) {
			error.value = err ? describeRequestError(err) : "Unable to start chat.";
			return;
		}
		await openConversation(conv.id, false);
	}

	function closeChat() {
		isOpen.value = false;
		isMinimized.value = false;
		unreadCount.value = 0;
		conversation.value = null;
		messages.value = [];
		error.value = "";
		writeStorage(STORAGE_CONVERSATION_KEY, null);
		writeStorage(STORAGE_MINIMIZED_KEY, null);
	}

	function toggleMinimize() {
		if (!isOpen.value) return;
		isMinimized.value = !isMinimized.value;
		writeStorage(STORAGE_MINIMIZED_KEY, isMinimized.value ? "1" : "0");
		if (!isMinimized.value && conversation.value) {
			unreadCount.value = 0;
			void catchError(markChatRead(conversation.value.id)).then(() => chatStore.refresh());
		}
	}

	async function sendMessage() {
		const conv = conversation.value;
		const body = draft.value.trim();
		const userId = profileStore.profile?.id;
		if (!conv || !body || isSending.value) return;

		const tempId = `optimistic-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
		const optimisticMsg: FloatingChatItem = {
			id: tempId,
			renderKey: tempId,
			conversationId: conv.id,
			kind: "text",
			body,
			createdAt: new Date().toISOString(),
			sequence: `${Date.now()}`,
			encrypted: conv.encryptionMode === "encrypted",
			sender: {
				username: profileStore.profile?.username ?? "",
				displayName: profileStore.profile?.displayName ?? profileStore.profile?.username ?? "You",
			},
		} as FloatingChatItem;

		isSending.value = true;
		error.value = "";
		try {
			await runOptimistic({
				key: `floating-chat:send:${conv.id}:${tempId}`,
				apply: () => {
					messages.value = [...messages.value, optimisticMsg];
					draft.value = "";
					return body;
				},
				commit: async () => {
					let sent: FloatingChatItem;
					if (conv.encryptionMode === "encrypted") {
						if (!userId) throw new Error("Encryption is unavailable.");
						const result = await sendEncryptedChatMessage(userId, conv.id, body);
						sent = { ...result.message, body: result.plaintext, renderKey: tempId };
					} else {
						sent = { ...(await sendChatMessage(conv.id, body, false)), renderKey: tempId };
					}
					const alreadyHasReal = messages.value.some((m) => m.id === sent.id);
					messages.value = alreadyHasReal ? messages.value.filter((m) => m.id !== tempId) : messages.value.map((m) => (m.id === tempId ? sent : m));
				},
				rollback: (prevDraft) => {
					messages.value = messages.value.filter((m) => m.id !== tempId);
					if (!draft.value) draft.value = prevDraft;
				},
				onError: (err) => {
					error.value = describeRequestError(err);
				},
			});
		} finally {
			isSending.value = false;
		}
	}

	function ensureEvents(isOnChatPage: () => boolean) {
		if (eventUnsubscribe) return;
		chatStore.start();
		chatStore.ensureConnected();
		eventUnsubscribe = chatStore.onChatEvent(async (event) => {
			const activeConv = conversation.value;
			if (event.type === "deleted" && isOpen.value && activeConv && event.conversationId === activeConv.id) {
				closeChat();
				return;
			}
			if (isOnChatPage()) return;
			if (event.type === "changed" && isOpen.value && activeConv && event.conversationId === activeConv.id) {
				const [msgErr, msgRes] = await catchError(getChatMessages(activeConv.id, { limit: 20 }));
				if (msgErr) {
					closeChat();
					return;
				}
				if (msgRes) {
					messages.value = await resolveMessages(activeConv, msgRes.messages);
				}
				return;
			}
			if (event.type === "resync") {
				if (isOpen.value && !isMinimized.value) return;
				const [convErr, convData] = await catchError(getChatConversations());
				if (convErr || !convData) return;
				const newest = convData.conversations
					.filter((c) => c.unread > 0 && c.lastMessage && c.lastMessage.kind === "text" && c.lastMessage.sender?.username !== profileStore.profile?.username)
					.sort((a, b) => new Date(b.lastMessage!.createdAt).getTime() - new Date(a.lastMessage!.createdAt).getTime())[0];
				if (newest?.lastMessage) {
					await showIncomingMessageToast(newest.id, newest.lastMessage);
				}
				return;
			}
			if (event.type !== "message") return;
			const isFromOther = event.message.sender?.username !== profileStore.profile?.username;
			if (isOpen.value && activeConv && event.conversationId === activeConv.id) {
				if (!isFromOther && messages.value.some((m) => m.id.startsWith("optimistic-"))) {
					return;
				}
				if (!messages.value.some((m) => m.id === event.message.id)) {
					const [decrypted] = await resolveMessages(activeConv, [event.message]);
					messages.value = [...messages.value, decrypted ?? event.message];
					if (event.message.kind === "system") {
						const [convErr, updatedConv] = await catchError(getChatConversation(activeConv.id));
						if (!convErr && updatedConv) conversation.value = updatedConv;
					}
				}
				if (isMinimized.value && isFromOther) {
					unreadCount.value += 1;
					await showIncomingMessageToast(event.conversationId, event.message);
				} else if (!isMinimized.value && !isFromOther) {
					void catchError(markChatRead(activeConv.id)).then(() => chatStore.refresh());
				}
				return;
			}
			if (isFromOther && event.message.kind === "text") {
				await showIncomingMessageToast(event.conversationId, event.message);
			}
		});
	}

	async function restoreOpenChat(isOnChatPage: () => boolean) {
		ensureEvents(isOnChatPage);
		if (restored || isMobileViewport()) return;
		restored = true;
		const savedId = readStorage(STORAGE_CONVERSATION_KEY);
		if (!savedId) return;
		const [err, conv] = await catchError(getChatConversation(savedId));
		if (err || !conv) {
			writeStorage(STORAGE_CONVERSATION_KEY, null);
			writeStorage(STORAGE_MINIMIZED_KEY, null);
			return;
		}
		await openConversation(conv.id, readStorage(STORAGE_MINIMIZED_KEY) === "1");
	}

	function reset() {
		eventUnsubscribe?.();
		eventUnsubscribe = null;
		restored = false;
		toastedMessageIds.clear();
		closeChat();
	}

	registerSessionReset(reset);

	return {
		isOpen,
		isMinimized,
		conversation,
		title,
		messages,
		draft,
		isLoading,
		loadingEarlier,
		hasMore,
		isSending,
		error,
		unreadCount,
		openConversation,
		loadEarlier,
		startDirectWith,
		closeChat,
		toggleMinimize,
		sendMessage,
		restoreOpenChat,
		reset,
	};
});
