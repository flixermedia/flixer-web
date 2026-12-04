# Networking & Connections

## What it is
**Networking & Connections** configures how Flixer binds to network interfaces, handles reverse-proxy headers, and verifies external/remote reachability.

## How to set it up
1. Open **Admin → Settings → Networking**.
2. Verify **Bind Address** and **HTTP/HTTPS Ports** (changing ports typically requires a server restart).
3. Enable **Trust Proxy / Forwarded Headers** if Flixer sits behind Nginx, Caddy, Traefik, or Cloudflare Tunnel so client IP addresses, HTTPS detection, and OAuth callbacks work accurately.
4. Check the **Connections** section to test remote access and verify your public endpoint is reachable.

## Troubleshooting
- **Wrong client IPs or infinite OAuth redirects**: Ensure your reverse proxy forwards `X-Forwarded-For`, `X-Forwarded-Proto`, and `Host`, and that **Trust Proxy** is enabled.
