# Server General Settings

## What it is
**Server** holds the foundational configuration for your Flixer instance—including its public display name, **Public Base URL**, default locale, user registration policy, and maintenance mode controls.

## How to set it up
1. Open **Admin → Settings → Server**.
2. Set your **Server Name** (displayed in page titles, emails, and connect screens).
3. Verify the **Public Base URL** (e.g., `https://flixer.yourdomain.com`)—this URL is used to build invite links, OAuth redirect URLs, and email action links.
4. Configure **Registration Policy** (Invite-only vs. Open Registration), **Default Language**, and **Maintenance Mode** when performing major upgrades.
5. Save your changes.

## Important
- Always ensure **Public Base URL** uses `https://` in production and has no trailing slash mismatch with your reverse proxy.
