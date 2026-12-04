# Webhooks

## What it is
**Webhooks** governs outbound HTTP event notifications—controlling whether users can create personal webhooks and maintaining an **Approved Destinations** allowlist so outbound requests can only target trusted domains or URLs.

## How to set it up
1. Open **Admin → Settings → Webhooks**.
2. Toggle **Allow Personal Webhooks** depending on whether non-admin users may configure their own webhook endpoints.
3. Add trusted hostnames or URL prefixes to the **Approved Destinations** allowlist (to prevent SSRF or unauthorized outbound traffic).
4. Configure default **Signing Secrets** and **Retry Policies**, then save.
