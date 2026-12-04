# DRM (Widevine)

## What it is
**DRM** configures **Widevine** digital rights management for protected video streams and provides an integrated **DRM Testing** suite to verify browser CDM (Content Decryption Module) support and test license acquisition.

## Prerequisites
- A valid Widevine license server URL and credentials from your DRM provider (if serving DRM-encrypted media).

## How to set it up
1. Open **Admin → Video Player → DRM**.
2. Enter your **Widevine License Server URL** and any required custom headers, tokens, or certificate URLs.
3. Click **Save**.
4. Scroll to the **DRM Testing** panel to:
   - Check whether the current browser supports Widevine (`com.widevine.alpha`) and which security levels are available.
   - Enter a test manifest URL and license URL to verify end-to-end encrypted playback.
