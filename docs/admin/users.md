# Users & Devices

## What it is
**Users** is where you manage every account on your Flixer server—including creating accounts, assigning **Admin** vs. **Member** roles, restricting library access, enforcing parental content ratings, and auditing signed-in client **Devices**.

## How to set it up
1. Open **Admin → Users → Users**.
2. Click **Create User** to provision an account directly (it is marked verified and can sign in immediately), or use **Admin → Users → Invites** to let people register via link.
3. Click **Edit** on any user to configure:
   - **Role**: Standard user or Administrator.
   - **Library Access**: Grant access to all libraries or restrict to specific ones.
   - **Parental Controls**: Maximum content rating and profile/PIN restrictions.
   - **Permissions**: Streaming, transcoding, downloading, media requests, and chat/call access.
4. Scroll down to the **Devices** section to view all active client sessions (browser, iOS, Android, TV), last-seen timestamps, IP addresses, and revoke individual sessions if a device is lost or compromised.

## Best Practices
- Follow least privilege: grant the **Admin** role only to trusted server operators.
- Periodically review **Devices** and revoke stale or unrecognized sessions.
