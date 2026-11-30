import { storeToRefs } from "pinia";
import { useChatCallStore, type CallPhase } from "../stores/chatCall";
import { ensurePinia } from "../stores/pinia";

export type { CallPhase };

/** Starts listening for calls; safe to call repeatedly. */
export function listenForChatCalls(): void {
	useChatCallStore(ensurePinia()).listen();
}

/** Checks whether the admin enabled calls; the call buttons stay hidden otherwise. */
export async function refreshChatCallAvailability(): Promise<void> {
	return useChatCallStore(ensurePinia()).refreshAvailability();
}

export function dismissCallNotice(): void {
	useChatCallStore(ensurePinia()).dismissNotice();
}

export function useChatCall() {
	const store = useChatCallStore(ensurePinia());
	const { available, phase, peerLabel, video, micMuted, cameraOff, notice, localStream, remoteStream } = storeToRefs(store);

	return {
		available,
		phase,
		peerLabel,
		video,
		micMuted,
		cameraOff,
		notice,
		localStream,
		remoteStream,
		startCall: store.startCall,
		accept: store.accept,
		decline: store.decline,
		hangUp: store.hangUp,
		toggleMic: store.toggleMic,
		toggleCamera: store.toggleCamera,
	};
}
