import { storeToRefs } from "pinia";
import { expectedPosition } from "./partyClock";
import { usePartyStore, type PartyCallSignal, type PartyStatus } from "../stores/party";
import { ensurePinia } from "../stores/pinia";

export { expectedPosition, type PartyCallSignal, type PartyStatus };

/** Subscribes to relayed voice signalling for the current party; returns an unsubscribe function. */
export function onPartyCallSignal(handler: (signal: PartyCallSignal) => void): () => void {
	return usePartyStore(ensurePinia()).onCallSignal(handler);
}

/** Sends ephemeral voice signalling to one member (or all when `to` is omitted); false when the socket is down. */
export function sendPartyCallSignal(callId: string, payload: string, to?: string): boolean {
	return usePartyStore(ensurePinia()).sendCallSignal(callId, payload, to);
}

export function useParty() {
	const store = usePartyStore(ensurePinia());
	const { party, latest, status, messages, chatOpen, unread, isHost, isGuest, partyLocked } = storeToRefs(store);

	return {
		party,
		latest,
		status,
		messages,
		chatOpen,
		unread,
		sendChat: store.sendChat,
		setChatOpen: store.setChatOpen,
		isHost,
		isGuest,
		partyLocked,
		unlockItem: store.unlockItem,
		start: store.start,
		join: store.join,
		leave: store.leave,
		resume: store.resume,
		reconnect: store.reconnect,
		sendVideoCommand: store.sendVideoCommand,
		inviteLink: store.inviteLink,
		expectedPosition,
	};
}
