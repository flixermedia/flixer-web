import { ref, readonly } from "vue";
import { createWsTunnel, type WsTunnelClient } from "flixer-api-client";
import { AUTH_INVALID_EVENT, getAccessToken } from "../api/client";
import { buildApiWebSocketUrl } from "../platform/serverConnection";

const connected = ref(false);
let client: WsTunnelClient | null = null;

function ensureTunnel(): WsTunnelClient {
	if (!client) {
		client = createWsTunnel({
			url: buildApiWebSocketUrl("/ws"),
			getToken: () => getAccessToken(),
			onStatusChange: (value) => {
				connected.value = value;
			},
		});
		if (typeof window !== "undefined") {
			window.addEventListener(AUTH_INVALID_EVENT, () => {
				client?.close();
			});
		}
	}
	return client;
}

/**
 * Shared multiplexed WebSocket tunnel (`WS /api/v1/ws`) for all realtime flixer-web features.
 * Keeps one authenticated socket per tab instead of opening separate connections per panel.
 */
export function useWsTunnel() {
	const tunnel = ensureTunnel();
	return {
		connected: readonly(connected),
		subscribe: (channel: string, onEvent: (data: unknown) => void) => tunnel.subscribe(channel, onEvent),
		send: (channel: string, payload: unknown) => tunnel.send(channel, payload),
		close: () => tunnel.close(),
	};
}
