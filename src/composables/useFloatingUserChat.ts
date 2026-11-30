import { storeToRefs } from "pinia";
import { useFloatingUserChatStore, type FloatingChatItem } from "../stores/floatingUserChat";
import { ensurePinia } from "../stores/pinia";

export type { FloatingChatItem };

export function useFloatingUserChat() {
	const store = useFloatingUserChatStore(ensurePinia());
	const { isOpen, isMinimized, conversation, title, messages, draft, isLoading, loadingEarlier, hasMore, isSending, error, unreadCount } = storeToRefs(store);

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
		openConversation: store.openConversation,
		loadEarlier: store.loadEarlier,
		startDirectWith: store.startDirectWith,
		closeChat: store.closeChat,
		toggleMinimize: store.toggleMinimize,
		sendMessage: store.sendMessage,
		restoreOpenChat: store.restoreOpenChat,
	};
}
