# Tasks & Indexer Queues

## What it is
**Tasks** combines three operational tools into one view:
1. **Indexer Queues**: Real-time visibility into media items currently queued for metadata fetching, FFprobe analysis, thumbnail/trickplay generation, and search indexing.
2. **Indexer Tasks**: Manual and automated indexing jobs for libraries.
3. **Scheduled Tasks**: Recurring server maintenance jobs (library scans, database cleanup, cache pruning, backup runs, and guide refreshes).

## How to set it up
1. Open **Admin → Library → Tasks**.
2. Monitor **Indexer Queues** when adding large batches of media to see throughput, active workers, and any failed items.
3. Under **Scheduled Tasks**, click a task to adjust its **Schedule / Interval** (cron expression or periodic interval) or toggle whether it runs automatically.
4. Click **Run Now** on any task to execute it immediately on demand.

## Best Practices
- Schedule heavy jobs (full library scans, trickplay extraction, backup snapshots) during off-peak hours to avoid competing with active user streams.
- If a queue stalls, inspect **Admin → Logging** for disk I/O, permission, or provider rate-limit errors.
