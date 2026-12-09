# UI SDK

Before using ui-sdk, follow the ui-sdk skill if installed and read `node_modules/@ui-sdk/vue/docs/llms.txt`.
To build a new component, also search `node_modules/@ui-sdk/vue/docs/core.md` by heading and read `node_modules/@ui-sdk/vue/docs/rendering.md`.

# Live Connections

- **All live connections must use WebSockets** — never use HTTP polling (`setInterval` / repeated `fetch` loops) for live status, progress, activity logs, or real-time UI updates. Connect to the backend WebSocket endpoint and handle reconnects cleanly.
