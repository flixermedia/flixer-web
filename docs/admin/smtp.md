# SMTP Email Settings

## What it is
**SMTP** configures the external mail relay Flixer uses to send transactional emails—including user invitations, email verification links, password resets, and notification digests.

## Prerequisites
- An SMTP account from a mail provider (e.g., Postmark, Resend, Amazon SES, Mailgun, Fastmail, or your own mail server) with host, port, and credentials.

## How to set it up
1. Open **Admin → Notifications → SMTP**.
2. Enter your **SMTP Host** and **Port** (`587` for STARTTLS or `465` for implicit TLS).
3. Select the matching **Encryption / TLS** mode.
4. Enter the **SMTP Username** and **Password / API Key**.
5. Set the **From Email Address** and **From Display Name** (ensure the domain is authorized by your SMTP provider’s SPF/DKIM records).
6. Click **Save**, then click **Send Test Email** to verify messages arrive in your inbox without landing in spam.

## Note
- If you prefer Flixer’s built-in mail server instead of an external SMTP relay, see **Admin → Mail**.
