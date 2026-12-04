# OAuth Applications

## What it is
**OAuth Applications** turns your Flixer server into an **OpenID Connect (OIDC) / OAuth 2.0 Identity Provider**, allowing external self-hosted apps (such as dashboards, request portals, wikis, or companion tools) to offer "Sign in with Flixer".

## How to set it up
1. Open **Admin → Users → OAuth Applications**.
2. Click **Create Application** (or **Register Client**).
3. Enter the **Application Name** and one or more exact **Redirect URIs** (the callback URLs provided by your external app).
4. Select allowed **Scopes** (e.g., `openid`, `profile`, `email`) and grant types.
5. Copy the generated **Client ID** and **Client Secret** into your external application’s OIDC configuration.
6. Use Flixer’s OIDC discovery URL (`<your-flixer-url>/.well-known/oauth-authorization-server/api/oidc` or the issuer URL shown in the panel).

## Troubleshooting
- **Redirect URI mismatch error**: Ensure the callback URL in your external app matches the registered Redirect URI character-for-character (including protocol, port, and trailing slash).
