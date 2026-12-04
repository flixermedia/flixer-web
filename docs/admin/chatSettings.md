# Chat Encryption Settings

## What it is
**Chat Settings** governs the default end-to-end encryption policy (powered by **MLS — Messaging Layer Security**) for new direct messages and group chats created on your Flixer server.

## How to set it up
1. Open **Admin → Communications → Chat**.
2. Choose the **Default Encryption Policy** for new conversations (e.g., **Required / Encrypted by Default** or **Optional**).
3. Save your changes. New conversations initiated by users will automatically provision MLS key packages according to this policy.

## Notes
- Existing conversations retain their original encryption mode; changing this setting applies to newly created chats.
