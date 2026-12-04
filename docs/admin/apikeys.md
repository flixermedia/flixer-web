# API Keys

## What it is
**API Keys** creates and manages long-lived bearer authentication tokens for automation scripts, monitoring tools, reverse-proxy health checks, and third-party integrations that need programmatic access to the Flixer API without using a user’s interactive password.

## How to set it up
1. Open **Admin → Users → API Keys**.
2. Click **Create API Key**.
3. Enter a clear **Label / Name** describing what the key is used for (e.g., `arr-webhook-sync`, `backup-cron`).
4. Copy the generated token immediately and store it securely in your secret manager or environment config—for security, the full secret is not displayed again after creation.
5. To rotate or decommission an integration, click **Revoke** next to the key to invalidate it immediately.

## Security Best Practices
- Create one key per integration rather than sharing a single key across multiple scripts.
- Rotate keys periodically and revoke unused keys promptly.
