<div align="center">

<img src="https://raw.githubusercontent.com/flixermedia/flixer/main/resources/logo/flixer-logo.png" alt="Flixer logo" width="112" />

# Flixer Web

**A cinematic interface for your own media.**

[Flixer](https://github.com/flixermedia/flixer) · [Documentation](https://docs.flixer.dev) · [Report an issue](https://github.com/flixermedia/flixer-web/issues)

</div>

---

> [!WARNING]
> **Under active development.** Flixer components and integration contracts may change. Review release notes before upgrading production installations.

> [!NOTE]
> **Role in Flixer:** Vue 3, TypeScript, Vite, and Tailwind CSS v4 frontend (plus Capacitor wrappers for Android, Android TV, and iOS). For a full deployment, start with [Flixer](https://github.com/flixermedia/flixer).

## Features

- **Media discovery & playback:** Browse libraries, series, search, watch parties, and adaptive streaming.
- **Responsive & TV-ready:** Desktop, tablet, mobile, and a dedicated 1280×720 TV mode with Quick Connect QR sign-in.
- **Admin & customization:** Guided setup, custom sign-in/standalone page builder, optional Stripe/Square payments, and logging/AI dashboards.
- **Native apps:** Capacitor projects for Android, Android TV (`npm run cap:android:tv`), and iOS.

## Getting started

### Run locally

Requires Node.js 18+ and npm:

```bash
git clone https://github.com/flixermedia/flixer-web.git
cd flixer-web
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies API and streamer requests to `http://localhost:8083` and `http://localhost:8091` by default.

### Native builds (Capacitor)

```bash
npm run cap:sync
npm run cap:android      # Android mobile (requires Android Studio/SDK)
npm run cap:android:tv   # Android TV debug APK
npm run cap:ios          # iOS (requires macOS/Xcode)
```

Set `CAPACITOR_LIVE_URL` before `cap:sync` for live reload during development.

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/api` | API prefix for production builds. |
| `VITE_API_PROXY_TARGET` | `http://localhost:8083` | Development API proxy target. |
| `VITE_STREAMER_PROXY_TARGET` | `http://localhost:8091` | Development streamer proxy target. |

## Testing & Storybook

```bash
npm test                 # Unit tests (Vitest)
npm run storybook        # Component explorer on http://localhost:6006
npm run build-storybook  # Static Storybook build
npm run test-storybook   # Story smoke, play, and a11y checks (Chromium)
npm run coverage         # Unit + story tests with v8 coverage
```

For automated UI screenshots (with best-effort PII redaction), run `npm run screenshots -- --help` against a running Flixer stack (requires `npx playwright install chromium`).

## Ecosystem

Part of the [Flixer](https://github.com/flixermedia/flixer) platform. See the [ecosystem guide](https://docs.flixer.dev/ecosystem) for all services.

## Contributing

Bug reports, pull requests, and documentation improvements are welcome. Open an [issue](https://github.com/flixermedia/flixer-web/issues) or submit a pull request.

## Licence

Check the applicable licence for this component before redistributing it.

---

<div align="center">

**Your media. Your server. Your rules.**

</div>
