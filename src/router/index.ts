import axios from "axios";
import { Capacitor } from "@capacitor/core";
import { createRouter, createWebHistory } from "vue-router";
import { AUTH_INVALID_EVENT, AUTH_TOKEN_CHANGED_EVENT, clearAccessToken, getAccessToken, validateAccessToken } from "../api";
import { useProfile } from "../composables/useProfile";
import { i18n } from "../i18n";
import { lastGate, setSetupRequiredHandler, setupGuard } from "../setup/setupGate";
import { getNativeServerUrl } from "../platform/serverConnection";
import { setTvMode } from "../platform/tvMode";
import { catchError } from "../utils/catchError";
import { oauthInteractionPath, signInForRoute } from "./oauthSignIn";
import { sanitizeRedirectTarget } from "./sessionRedirect";

declare module "vue-router" {
	interface RouteMeta {
		requiresAuth?: boolean;
		requiresAdmin?: boolean;
	}
}

const router = createRouter({
	history: createWebHistory(import.meta.env.BASE_URL),
	scrollBehavior(to, from, savedPosition) {
		if (savedPosition) return savedPosition;
		if (to.hash.startsWith("#logger-filter=")) return false;
		if (to.hash) return { el: to.hash };
		// Same-page query changes (e.g. admin/settings tabs) keep their scroll position.
		if (to.path === from.path) return false;
		return { top: 0, behavior: "smooth" };
	},
	routes: [
		{
			path: "/connect",
			name: "connect",
			component: () => import("../views/ConnectServerView.vue"),
		},
		{
			path: "/quick-setup",
			name: "quick-setup",
			component: () => import("../views/QuickSetupView.vue"),
		},
		{
			path: "/setup",
			name: "setup",
			component: () => import("../views/SetupView.vue"),
		},
		{
			path: "/unavailable",
			name: "unavailable",
			component: () => import("../views/UnavailableView.vue"),
		},
		{
			path: "/login",
			name: "login",
			component: () => import("../views/LoginView.vue"),
		},
		{
			path: "/oauth/sign-in",
			name: "oauth-sign-in",
			component: () => import("../views/LoginView.vue"),
		},
		{
			path: "/auth/provider-callback",
			name: "external-auth-callback",
			component: () => import("../views/LoginView.vue"),
		},
		{
			path: "/quick-connect",
			name: "quick-connect",
			component: () => import("../views/QuickConnectView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/oauth/interaction/:uid",
			name: "oauth-interaction",
			component: () => import("../views/OidcInteractionView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/oauth/error",
			name: "oauth-error",
			component: () => import("../views/OidcErrorView.vue"),
		},
		{
			path: "/passkey/callback",
			name: "passkey-callback",
			component: () => import("../views/PasskeyCallbackView.vue"),
		},
		{
			path: "/passkey/handoff/:handoffId",
			name: "passkey-handoff",
			component: () => import("../components/auth/NativePasskeyHandoff.vue"),
			props: (route) => ({
				handoffId: String(route.params.handoffId),
				state: typeof route.query.state === "string" ? route.query.state : "",
			}),
		},
		{
			path: "/register",
			name: "register",
			component: () => import("../views/LoginView.vue"),
		},
		{
			path: "/invite/:code",
			name: "invite",
			component: () => import("../views/InviteView.vue"),
		},
		{
			path: "/pages/:slug",
			name: "custom-page",
			component: () => import("../components/pageBuilder/CustomPageView.vue"),
		},
		{
			path: "/admin/page-builder/:slug?",
			name: "page-builder",
			component: () => import("../components/pageBuilder/PageBuilderView.vue"),
			meta: { requiresAuth: true, requiresAdmin: true },
		},
		{
			path: "/verify-email",
			name: "verify-email",
			component: () => import("../views/VerifyEmailView.vue"),
		},
		{
			path: "/",
			name: "home",
			component: () => import("../components/pageBuilder/HomeEntryView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/discover",
			name: "discover",
			component: () => import("../views/DiscoverView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/requests",
			name: "requests",
			component: () => import("../views/RequestsView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/request/:type/:id",
			name: "request-item",
			component: () => import("../views/RequestItemView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/plugins/:pluginId/:pageId",
			name: "plugin-page",
			component: () => import("../views/PluginPageView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/u/:username",
			name: "profile",
			component: () => import("../views/ProfileView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/friend-invite/:token",
			name: "friend-invite",
			component: () => import("../views/FriendInviteView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/people",
			name: "people",
			component: () => import("../views/PeopleView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/inbox",
			name: "inbox",
			redirect: (to) => ({ name: "chat", query: { ...to.query, tab: "mail" } }),
			meta: { requiresAuth: true },
		},
		{
			path: "/notifications",
			name: "notifications",
			component: () => import("../views/NotificationsView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/history",
			name: "history",
			redirect: { name: "settings", query: { tab: "defaultPlayback", playbackTab: "history" } },
			meta: { requiresAuth: true },
		},
		{
			path: "/up-next",
			name: "up-next",
			component: () => import("../views/UserMediaListView.vue"),
			props: { kind: "queue" },
			meta: { requiresAuth: true },
		},
		{
			path: "/downloads/:groupKind?/:groupId?",
			name: "downloads",
			component: () => import("../views/DownloadsView.vue"),
			props: true,
			meta: { requiresAuth: true },
		},
		{
			path: "/collections/automatic/:id",
			name: "automatic-collection",
			component: () => import("../views/VideoCollectionsView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/collections/:id?",
			name: "video-collections",
			component: () => import("../views/VideoCollectionsView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/dismissed-recommendations",
			name: "dismissed-recommendations",
			component: () => import("../views/UserMediaListView.vue"),
			props: { kind: "dismissed" },
			meta: { requiresAuth: true },
		},
		{
			path: "/chat/:id?",
			name: "chat",
			component: () => import("../views/ChatView.vue"),
			props: true,
			meta: { requiresAuth: true },
		},
		{
			path: "/issues/:id?",
			name: "issues",
			component: () => import("../views/IssueReportsView.vue"),
			props: true,
			meta: { requiresAuth: true },
		},
		{
			path: "/party/:id",
			name: "party",
			component: () => import("../views/PartyJoinView.vue"),
			props: true,
			meta: { requiresAuth: true },
		},
		{
			path: "/playlists/:id",
			name: "playlist",
			component: () => import("../views/PlaylistView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/media/:id",
			name: "media-item",
			component: () => import("../views/MediaItemView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/person/:id",
			name: "person",
			component: () => import("../views/PersonView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/settings",
			name: "settings",
			component: () => import("../views/SettingsView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/admin",
			name: "admin",
			component: () => import("../views/AdminView.vue"),
			meta: { requiresAuth: true, requiresAdmin: true },
		},
		{
			path: "/dj",
			name: "flixer-dj-studio",
			component: () => import("../views/FlixerDjView.vue"),
			meta: { requiresAuth: true, hideChrome: true },
		},
		{
			path: "/dj/:stationId",
			name: "flixer-dj",
			component: () => import("../views/FlixerDjView.vue"),
			meta: { requiresAuth: true, requiresAdmin: true, hideChrome: true },
		},
		{
			path: "/admin/docs/:page?",
			name: "admin-docs",
			component: () => import("../views/AdminDocView.vue"),
			meta: { requiresAuth: true, requiresAdmin: true },
		},
		{
			path: "/admin/cloud/callback",
			name: "admin-cloud-callback",
			component: () => import("../views/AdminCloudCallbackView.vue"),
			meta: { requiresAuth: true, requiresAdmin: true },
		},
		{
			path: "/admin/activity",
			name: "admin-activity",
			component: () => import("../views/AdminActivityView.vue"),
			meta: { requiresAuth: true, requiresAdmin: true },
		},
		{
			path: "/movies",
			name: "movies",
			component: () => import("../views/BrowseView.vue"),
			props: { kind: "movies" },
			meta: { requiresAuth: true },
		},
		{
			path: "/tv",
			name: "tv-home",
			component: () => import("../views/HomeView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/shows",
			name: "tv",
			component: () => import("../views/BrowseView.vue"),
			props: { kind: "tv" },
			meta: { requiresAuth: true },
		},
		{
			path: "/music",
			name: "music",
			component: () => import("../views/BrowseView.vue"),
			props: { kind: "music" },
			meta: { requiresAuth: true },
		},
		{
			path: "/books",
			name: "books",
			component: () => import("../views/BrowseView.vue"),
			props: { kind: "books" },
			meta: { requiresAuth: true },
		},
		{
			path: "/read/:id",
			name: "book-reader",
			component: () => import("../views/BookReaderView.vue"),
			props: true,
			meta: { requiresAuth: true, hideChrome: true },
		},
		{
			path: "/lyrics",
			name: "lyrics",
			component: () => import("../views/LyricsView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/federated-checkout/:sessionId",
			name: "federated-checkout",
			component: () => import("../views/FederatedCheckoutView.vue"),
		},
		{
			path: "/guide",
			name: "guide",
			component: () => import("../views/EpgView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/live/:channelId",
			name: "live-player",
			component: () => import("../views/LivePlayerView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/tv/player",
			name: "tv-player",
			component: () => import("../views/TvPlayerView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/search",
			name: "search",
			component: () => import("../views/SearchView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/player-test",
			name: "player-test",
			component: () => import("../views/PlayerTestView.vue"),
			meta: { requiresAuth: true },
		},
		{
			path: "/passkeys",
			redirect: { path: "/settings", query: { tab: "passkeys" } },
		},
		{
			path: "/:pathMatch(.*)*",
			redirect: "/",
		},
	],
});

// Re-checking the session on every click adds a full round trip to each navigation; the 401 interceptor still catches a revoked token on any real call.
const SESSION_VALIDATION_TTL_MS = 2 * 60_000;
let sessionValidatedAt = 0;
let sessionValidation: Promise<boolean> | null = null;

function resetSessionValidation() {
	sessionValidatedAt = 0;
	sessionValidation = null;
}

if (typeof window !== "undefined") {
	window.addEventListener(AUTH_TOKEN_CHANGED_EVENT, resetSessionValidation);
	window.addEventListener(AUTH_INVALID_EVENT, resetSessionValidation);
}

async function isSessionValid(): Promise<boolean> {
	if (Date.now() - sessionValidatedAt < SESSION_VALIDATION_TTL_MS) return true;
	const refresh = (sessionValidation ??= validateAccessToken()
		.then((valid) => {
			if (valid) sessionValidatedAt = Date.now();
			return valid;
		})
		.finally(() => {
			sessionValidation = null;
		}));
	// Once validated in this tab, revalidate in the background so clicks never stall waiting on a round-trip; the 401 interceptor still catches revoked tokens.
	if (sessionValidatedAt > 0) {
		void refresh.then((valid) => {
			if (!valid) {
				clearAccessToken();
				if (router.currentRoute.value.meta.requiresAuth) {
					void router.replace(signInForRoute(router.currentRoute.value.name, router.currentRoute.value.fullPath));
				}
			}
		}).catch(() => {});
		return true;
	}
	return refresh;
}

let initialNavigation = true;
router.afterEach(() => {
	initialNavigation = false;
});

router.beforeEach(async (to) => {
	if (to.name === "tv-home") setTvMode(true);
	if (to.name === "connect") return Capacitor.isNativePlatform() ? true : { name: "login" };
	if (Capacitor.isNativePlatform() && !getNativeServerUrl()) return { name: "connect" };
	if (to.name === "passkey-callback" || to.name === "passkey-handoff") return true;

	const accessToken = getAccessToken();
	if (!navigator.onLine && accessToken) {
		if (to.name === "home") return { name: "downloads" };
		return true;
	}

	if (initialNavigation) window.__flixerStartupProgress?.(76, "Checking server setup");
	const setupRedirect = await setupGuard(to);
	if (setupRedirect !== true) return setupRedirect;

	const isAuthRoute = to.name === "login" || to.name === "register" || to.name === "oauth-sign-in";

	if (isAuthRoute && to.query.sessionCheck === "unavailable") {
		return true;
	}

	if (!to.meta.requiresAuth && !isAuthRoute) {
		if (initialNavigation) window.__flixerStartupProgress?.(92, "Loading page");
		return true;
	}

	if (!accessToken) {
		if (initialNavigation) window.__flixerStartupProgress?.(92, "Loading sign-in");
		return to.meta.requiresAuth ? signInForRoute(to.name, to.fullPath) : true;
	}

	// Offline: trust the stored token so the cached app can still render.
	if (!navigator.onLine) {
		return true;
	}

	if (initialNavigation) window.__flixerStartupProgress?.(85, "Verifying session");
	const [error, isValid] = await catchError(isSessionValid());
	if (error) {
		if (axios.isAxiosError(error) && error.response?.status === 401) {
			clearAccessToken();
			return isAuthRoute ? true : signInForRoute(to.name, to.fullPath);
		}

		const { redirect: rawRedirect, ...restQuery } = to.query;
		const redirect = sanitizeRedirectTarget(rawRedirect) ?? (isAuthRoute ? undefined : sanitizeRedirectTarget(to.fullPath));
		return {
			name: to.name === "oauth-interaction" || to.name === "oauth-sign-in" ? "oauth-sign-in" : "login",
			query: {
				...restQuery,
				...(redirect ? { redirect } : {}),
				sessionCheck: "unavailable",
			},
		};
	}

	if (!isValid) {
		clearAccessToken();
		return isAuthRoute ? true : signInForRoute(to.name, to.fullPath);
	}

	if (to.meta.requiresAdmin) {
		const { profile, load } = useProfile();
		await load();
		if (profile.value?.role !== "admin") {
			return { name: "home" };
		}
	}

	if (!isAuthRoute) {
		const { profile, load } = useProfile();
		await load();
		if (to.name === "admin" && to.query.tab === "issues" && to.query.page !== "issueReports") {
			return { name: "issues" };
		}
		if (profile.value?.id) {
			const userId = profile.value.id;
			void import("../composables/chatMlsClient")
				.then(({ initializeChatMlsDevice }) => initializeChatMlsDevice(userId))
				.catch((error: unknown) => {
					console.error("[chat encryption] device provisioning failed", error);
				});
		}
	}

	const gate = lastGate();
	if (gate?.kind === "setup") {
		const signInAllowed = to.name === "login" && gate.status.state !== "not_started";
		if (to.name !== "setup" && !signInAllowed) {
			return { name: "setup" };
		}
		if (isAuthRoute) {
			return { name: "setup" };
		}
	}

	return isAuthRoute ? (oauthInteractionPath(to.query.redirect) ?? { name: "home" }) : true;
});

setSetupRequiredHandler(() => {
	if (router.currentRoute.value.name !== "setup") void router.replace({ name: "setup" });
});

router.afterEach((to) => {
	const gate = lastGate();
	if (gate?.kind === "setup" && to.name !== "setup" && to.name !== "unavailable" && to.name !== "quick-setup") {
		const signInAllowed = to.name === "login" && gate.status.state !== "not_started";
		if (!signInAllowed) {
			void router.replace({ name: "setup" });
		}
	}
	document.title = to.name === "setup" ? i18n.global.t("setup.title") : to.name === "register" ? i18n.global.t("router.registerTitle") : to.name === "login" || to.name === "oauth-sign-in" ? i18n.global.t("router.loginTitle") : i18n.global.t("router.defaultTitle");
});

export default router;
