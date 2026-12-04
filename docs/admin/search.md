# Search

## What it is
**Search** manages Flixer’s **Meilisearch** integration, delivering instant, typo-tolerant full-text search across movies, TV shows, episodes, music artists, albums, tracks, and people.

## Prerequisites
- A running **Meilisearch** instance reachable by your Flixer server (included in standard Flixer compose stacks or self-hosted separately).

## How to set it up
1. Open **Admin → Library → Search**.
2. Enter the **Meilisearch Host URL** (e.g., `http://meilisearch:7700` or `http://127.0.0.1:7700`).
3. Enter the **Master / API Key** configured on your Meilisearch server (if authentication is enabled).
4. Click **Test Connection** to verify Flixer can communicate with Meilisearch.
5. Click **Reindex All** after initial setup—or after major library imports—to push all catalog documents into Meilisearch.
6. Monitor index document counts, task queue status, and health directly from this panel.

## Troubleshooting
- **New media doesn’t appear in search**: Check if the Meilisearch indexing queue is caught up or trigger an incremental/full reindex.
- **Connection refused**: Confirm Meilisearch is running on the configured port and firewall/Docker network rules allow traffic from Flixer.
