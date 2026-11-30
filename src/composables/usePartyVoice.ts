import { storeToRefs } from "pinia";
import { PARTY_VOICE_MAX_PEERS, usePartyVoiceStore } from "../stores/partyVoice";
import { ensurePinia } from "../stores/pinia";

export { PARTY_VOICE_MAX_PEERS };

export async function refreshPartyVoiceAvailability(): Promise<void> {
	return usePartyVoiceStore(ensurePinia()).refreshAvailability();
}

/** Starts listening for voice signalling; safe to call repeatedly. */
export function listenForPartyVoice(): void {
	const store = usePartyVoiceStore(ensurePinia());
	store.listen();
	void store.refreshAvailability();
}

export function usePartyVoice() {
	const store = usePartyVoiceStore(ensurePinia());
	store.listen();
	const { active, joining, available, micMuted, notice, connectedPeers, peerCount } = storeToRefs(store);

	return {
		active,
		joining,
		available,
		micMuted,
		notice,
		connectedPeers,
		peerCount,
		join: store.join,
		leave: () => store.leave(),
		toggleMic: store.toggleMic,
	};
}
