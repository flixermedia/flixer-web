# Mail Domains

## What it is
**Mail Domains** registers the custom domains used by Flixer’s built-in mail server and generates the exact **MX**, **SPF**, **DKIM**, and **DMARC** DNS records required for authenticated email delivery.

## How to set it up
1. Open **Admin → Mail → Domains**.
2. Click **Add Domain** and enter your domain (e.g., `mail.example.com` or `example.com`).
3. Copy each generated DNS record (**MX**, **SPF TXT**, **DKIM TXT**, and **DMARC TXT**) into your DNS provider’s dashboard.
4. Wait for DNS propagation and click **Verify DNS** to confirm all records pass validation.

## Troubleshooting
- **DKIM/SPF failing**: Double-check that your DNS provider did not double-append the domain name to the record host, and wait a few minutes for DNS TTLs to refresh.
