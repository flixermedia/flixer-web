/** True when the WebCrypto SubtleCrypto API is available (HTTPS or localhost Secure Context). */
export function isWebCryptoAvailable(): boolean {
	return typeof crypto !== "undefined" && typeof crypto.subtle !== "undefined";
}
