# Logging

## What it is
**Logging** is Flixer’s built-in observability and diagnostics console. It provides real-time **Live Tail** streaming, historical log search, automatic **Error Grouping**, **Correlation ID** tracing, retention/quota management, and **Remote Logger Pairing** for connected clients or services.

## How to set it up
1. Open **Admin → Logging**.
2. Under **Configuration / Retention & Quota**:
   - Set the **Log Level** (Info, Warn, Error, Debug) appropriate for your environment.
   - Configure **Retention Days** and **Maximum Storage Quota** so logs cannot exhaust disk space.
   - Tune **Rate Limits** if noisy clients or services are logging heavily.
3. Use **History** to search past events by severity, application/source, or message text, and click a correlation ID to trace a full request lifecycle.
4. Use **Live Tail** to watch real-time server events while reproducing an issue.
5. Optionally use **Pairing & Credentials** to authorize external Flixer apps or companion services to ship logs to this server.

## Best Practices
- Keep log level at `Info` in production and switch to `Debug` temporarily when diagnosing a specific issue.
