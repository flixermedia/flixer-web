# Backups

## What it is
**Backups** creates and manages full snapshots of your Flixer server database, configuration, and critical state so you can recover quickly from hardware failure, accidental deletion, or botched upgrades.

## How to set it up
1. Open **Admin → Settings → Backups**.
2. Set the **Backup Directory** (ideally on a separate physical drive, NAS, or cloud-synced mount—not the same disk as your database).
3. Configure **Automatic Backup Schedule** (e.g., daily at 03:00) and **Retention Count** (how many recent archives to keep).
4. Click **Create Backup Now** to test a manual snapshot immediately.
5. Verify you can **Download** an archive or select one to **Restore** if ever needed.

## Best Practices
- Follow the 3-2-1 rule: keep at least one copy of your backups off-server in case the host machine fails.
