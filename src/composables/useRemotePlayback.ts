import { storeToRefs } from "pinia";
import { ensurePinia } from "../stores/pinia";
import {
	useRemotePlaybackStore,
	type RemoteCastItem,
	type RemotePlaybackCommand,
	type RemotePlaybackDevice,
	type RemotePlaybackState,
} from "../stores/remotePlayback";

export type { RemoteCastItem, RemotePlaybackCommand, RemotePlaybackDevice, RemotePlaybackState };

export function startRemotePlayback(): void {
	useRemotePlaybackStore(ensurePinia()).start();
}

export function stopRemotePlayback(): void {
	useRemotePlaybackStore(ensurePinia()).stop();
}

export function publishRemotePlayback(state: RemotePlaybackState | null): void {
	useRemotePlaybackStore(ensurePinia()).publish(state);
}

export function registerRemoteCommandHandler(handler: (command: RemotePlaybackCommand) => boolean | Promise<boolean>): () => void {
	return useRemotePlaybackStore(ensurePinia()).registerCommandHandler(handler);
}

export function registerRemotePreviewHandler(handler: (position: number) => Promise<string | null>): () => void {
	return useRemotePlaybackStore(ensurePinia()).registerPreviewHandler(handler);
}

export function onRemotePreview(listener: (requestId: string, dataUrl: string) => void): () => void {
	return useRemotePlaybackStore(ensurePinia()).onPreview(listener);
}

export function requestRemotePreview(targetClientId: string, position: number): string | null {
	return useRemotePlaybackStore(ensurePinia()).requestPreview(targetClientId, position);
}

export function sendRemotePlaybackCommand(targetClientId: string, command: RemotePlaybackCommand): boolean {
	return useRemotePlaybackStore(ensurePinia()).sendCommand(targetClientId, command);
}

export function useRemotePlayback() {
	const store = useRemotePlaybackStore(ensurePinia());
	const { devices, otherDevices, status } = storeToRefs(store);

	return {
		clientId: store.clientId,
		devices,
		otherDevices,
		status,
		sendCommand: store.sendCommand,
		connect: store.start,
	};
}
