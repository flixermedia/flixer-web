import axios from "axios";
import { ref } from "vue";
import { clearAccessToken, logout } from "../api";
import { i18n } from "../i18n";
import { notify } from "./notify";
import { useAudioPlayer } from "./useAudioPlayer";
import { useParty } from "./useParty";
import { clearPluginPages } from "./usePluginPages";
import { useProfile } from "./useProfile";
import { useVideoOverlay } from "./useVideoOverlay";
import { catchError } from "../utils/catchError";
import { oauthInteractionPath } from "../router/oauthSignIn";
import { resetSessionStores } from "../stores/pinia";
import { waitForNativeImageCacheClear } from "./nativeImageCache";

const SIGN_OUT_WAIT_MS = 4000;

function withTimeout<T>(work: Promise<T>): Promise<T | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<undefined>((resolve) => {
		timer = setTimeout(() => resolve(undefined), SIGN_OUT_WAIT_MS);
	});
	return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

function notifySignOutError(error: unknown) {
	if (axios.isAxiosError(error) && error.response?.status !== 401) {
		notify.error(i18n.global.t("errors.signOutNetwork"));
	} else if (!axios.isAxiosError(error)) {
		notify.error(i18n.global.t("errors.signOutGeneric"));
	}
}

export function useSignOut() {
	const isSigningOut = ref(false);

	async function signOut(redirect?: string) {
		const interaction = oauthInteractionPath(redirect);
		const destination = interaction ? `/oauth/sign-in?${new URLSearchParams({ redirect: interaction })}` : "/login";
		if (isSigningOut.value) return;
		isSigningOut.value = true;

		try {
			let signOutError: unknown;

			try {
				useAudioPlayer().stop();
				useVideoOverlay().close();
			} catch (error: unknown) {
				signOutError = error;
			}

			// A slow server must not trap the user on the sign-out spinner; local state is cleared either way.
			const [partyError] = await catchError(withTimeout(Promise.resolve().then(() => useParty().leave())));
			signOutError ??= partyError;

			const [logoutError] = await catchError(withTimeout(logout()));
			signOutError ??= logoutError;

			const [cleanupError] = await catchError(
				Promise.resolve().then(() => {
					clearAccessToken();
					useProfile().clear();
					resetSessionStores();
					clearPluginPages();
				}),
			);
			signOutError ??= cleanupError;

			const [artworkCleanupError] = await catchError(waitForNativeImageCacheClear());
			signOutError ??= artworkCleanupError;

			if (signOutError) notifySignOutError(signOutError);
			window.location.replace(destination);
		} finally {
			isSigningOut.value = false;
		}
	}

	return { isSigningOut, signOut };
}
