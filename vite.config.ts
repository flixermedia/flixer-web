import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import vue from "@vitejs/plugin-vue";
import { existsSync, readFileSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { createLogger, defineConfig, loadEnv, type ProxyOptions, type ServerWatchOptions } from "vite";
import { VitePWA, type ManifestOptions } from "vite-plugin-pwa";
import type { GenerateSWOptions } from "workbox-build";

const logger = createLogger();
const logError = logger.error;
logger.error = (message, options) => {
	const error = options?.error;
	if (/(?:http|ws) proxy (?:socket )?error:/.test(message) && error && "code" in error && error.code === "ECONNREFUSED") {
		return;
	}
	logError(message, options);
};

const certPath = "certs/origin.pem";
const keyPath = "certs/origin.key";
const hasOriginCert = existsSync(certPath) && existsSync(keyPath);

const env = loadEnv("development", process.cwd(), "VITE_");
const apiProxyTarget = env.VITE_API_PROXY_TARGET || "http://localhost:8083";
const streamerProxyTarget = env.VITE_STREAMER_PROXY_TARGET || "http://localhost:8091";

const watch: ServerWatchOptions = {
	// ignored: ["**/locales/**", "!**/locales/**/en.json"],
};

const proxyOptions: Record<string, string | ProxyOptions> = {
	"/.well-known/oauth-authorization-server/api/oidc": { target: apiProxyTarget, xfwd: true },
	"/api/oidc": { target: apiProxyTarget, xfwd: true },
	"/api/socket.io": {
		target: apiProxyTarget,
		changeOrigin: true,
		ws: true,
		configure: (proxy) => {
			proxy.on("proxyReq", (proxyReq) => proxyReq.removeHeader("origin"));
			proxy.on("proxyReqWs", (proxyReq) => proxyReq.removeHeader("origin"));
		},
	},
	"/api": {
		target: apiProxyTarget,
		changeOrigin: true,
		ws: true,
		configure: (proxy) => {
			proxy.on("proxyReq", (proxyReq) => proxyReq.removeHeader("origin"));
			proxy.on("proxyReqWs", (proxyReq) => proxyReq.removeHeader("origin"));
		},
	},
	"/streamer": {
		target: streamerProxyTarget,
		changeOrigin: true,
		ws: true,
		configure: (proxy) => {
			proxy.on("proxyReq", (proxyReq) => proxyReq.removeHeader("origin"));
			proxy.on("proxyReqWs", (proxyReq) => proxyReq.removeHeader("origin"));
		},
	},
};

const isInvitesMode = process.env.APP_MODE === "invites" || process.env.VITE_APP_MODE === "invites";

const manifestOptions: Partial<ManifestOptions> | false = isInvitesMode
	? {
			name: "Flixer Invites",
			short_name: "Invites",
			description: "Flixer Invites System",
			start_url: "/",
			scope: "/",
			display: "standalone",
			background_color: "#080811",
			theme_color: "#080811",
			icons: [
				{ src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
				{ src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
				{ src: "pwa-maskable-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
			],
		}
	: {
			name: "Flixer",
			short_name: "Flixer",
			description: "Your personal streaming experience.",
			start_url: "/",
			scope: "/",
			display: "standalone",
			background_color: "#080811",
			theme_color: "#080811",
			icons: [
				{ src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
				{ src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
				{ src: "pwa-maskable-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
			],
		};

const workboxOptions: Partial<GenerateSWOptions> = {
	globPatterns: ["**/*.{js,css,html,png,woff2,mp3}", "favicon.svg", "icons.svg"],
	// Heavy admin, scanner, and adaptive-player bundles are cached on first use instead of at install.
	globIgnores: ["**/*monaco*", "**/editor.worker*", "**/MonacoEditor*", "**/*shaka*", "**/*charts*", "**/*zxing*", "**/*flag-icons*"],
	maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
	navigateFallback: "/index.html",
	navigateFallbackDenylist: [/^\/api\//],
	cleanupOutdatedCaches: true,
	importScripts: isInvitesMode ? [] : ["push-sw.js"],
	runtimeCaching: [
		{
			// Country flags (hashed filenames) are cached on first view instead of bloating the install.
			urlPattern: ({ url }) => url.pathname.startsWith("/assets/") && url.pathname.endsWith(".svg"),
			handler: "CacheFirst",
			options: {
				cacheName: "flixer-flags",
				expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 90 },
				cacheableResponse: { statuses: [200] },
			},
		},
		{
			// Profile pictures have unique, immutable filenames.
			urlPattern: ({ url }) => url.pathname.startsWith("/api/auth/avatars/"),
			handler: "CacheFirst",
			options: {
				cacheName: "flixer-avatars",
				expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 * 30 },
				cacheableResponse: { statuses: [200] },
			},
		},
		{
			// Never cache authenticated API data.
			urlPattern: ({ url }) => url.pathname.startsWith("/api/"),
			handler: "NetworkOnly",
		},
	],
};

// https://vite.dev/config/
export default defineConfig({
	customLogger: logger,
	optimizeDeps: { include: ["vccs", "motion-v", "vccs > eventemitter3"] },
	build: {
		rollupOptions: {
			input: isInvitesMode
				? {
						app: "index.invites.html",
					}
				: {
						app: "index.html",
						"push-sw": "src/push-sw.ts",
					},
			output: {
				entryFileNames: (chunk) => (chunk.name === "push-sw" ? "push-sw.js" : "assets/[name]-[hash].js"),
				manualChunks(id) {
					if (id.includes("node_modules/shaka-player")) return "shaka";
					if (id.includes("node_modules/ts-mls") || id.includes("node_modules/@hpke")) return "mls";
					if (id.includes("node_modules/nuxt-charts") || id.includes("node_modules/vccs") || id.includes("node_modules/d3-")) return "charts";
					if (id.includes("node_modules/@ui-sdk") || id.includes("node_modules/reka-ui")) return "ui-sdk";
					if (id.includes("node_modules/vue/") || id.includes("node_modules/@vue/") || id.includes("node_modules/vue-router") || id.includes("node_modules/vue-i18n")) return "vue-core";
					return undefined;
				},
			},
		},
	},
	resolve: {
		alias: existsSync(resolve(import.meta.dirname, "../flixer-dj/src/index.ts"))
			? [
					{ find: "@flixermedia/dj/style.css", replacement: resolve(import.meta.dirname, "../flixer-dj/src/styles/theme.css") },
					{ find: "@flixermedia/dj", replacement: resolve(import.meta.dirname, "../flixer-dj/src/index.ts") },
				]
			: [],
		dedupe: ["vue", "vue-router"],
		extensions: [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".json"],
	},
	plugins: [
		vue(),
		tailwindcss(),
		...(hasOriginCert ? [] : [basicSsl()]),
		VitePWA({
			registerType: "autoUpdate",
			includeAssets: ["favicon.svg", "favicon-48.png", "apple-touch-icon.png"],
			manifest: manifestOptions,
			workbox: workboxOptions,
		}),
		...(isInvitesMode
			? [
					{
						name: "invites-dist-rename",
						closeBundle() {
							if (existsSync("dist/index.invites.html")) {
								renameSync("dist/index.invites.html", "dist/index.html");
							}
						},
						configureServer(server: import("vite").ViteDevServer) {
							server.middlewares.use((req, _res, next) => {
								if (req.url === "/" || req.url === "/index.html" || req.url?.startsWith("/admin") || req.url?.startsWith("/invite") || req.url?.startsWith("/verify") || req.url?.startsWith("/login")) {
									req.url = "/index.invites.html";
								}
								next();
							});
						},
					},
				]
			: []),
	],
	// Preview serves on the dev port too; host, https and the proxy are inherited from `server`.
	preview: {
		host: "0.0.0.0",
		port: 5173,
		strictPort: true,
		allowedHosts: true,
		...(hasOriginCert ? { https: { cert: readFileSync(certPath), key: readFileSync(keyPath) } } : {}),
		proxy: proxyOptions,
	},
	server: {
		host: "0.0.0.0",
		port: 5175,
		allowedHosts: true,
		fs: { allow: [".."] },
		...(hasOriginCert ? { https: { cert: readFileSync(certPath), key: readFileSync(keyPath) } } : {}),
		proxy: proxyOptions,
		watch: watch,
	},
});
