# Duplicate Suggestions

## What it is
**Duplicates** scans your indexed catalog for items that share identical external provider IDs (such as the same TMDb, TVDb, or IMDb ID) across different files or libraries. This helps you spot accidental double-imports, leftover lower-quality copies, or overlapping library paths.

## How to set it up
1. Scan your libraries and ensure items are matched with external provider IDs.
2. Open **Admin → Library → Duplicates**.
3. Review each grouped suggestion—inspecting file paths, container formats, resolution, and bitrate.
4. Choose how to resolve each group:
   - **Keep Both / Dismiss** if you intentionally keep multiple versions (e.g., 4K HDR and 1080p SDR) or separate editions.
   - **Remove / Clean Up** the redundant entry or file if it was an accidental duplicate.

## Tips
- If duplicates keep reappearing after scans, check **Admin → Library → Libraries** to ensure no two libraries point to the same or nested folder paths.
