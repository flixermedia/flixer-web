# Libraries

## What it is
**Libraries** defines the root media folders on your server and tells Flixer how to classify, scan, and present your collections—including **Movies**, **TV Shows**, **Music**, and other media types.

Flixer’s indexer watches configured library paths, extracts technical stream metadata via FFmpeg/FFprobe, matches titles against your enabled Metadata Providers, and generates artwork, trickplay previews, and search index entries.

## Prerequisites
- Media folders must be mounted and readable by the Flixer server process (or Docker container volume).
- Configure at least one metadata provider under **Admin → Providers → Metadata Providers** for automatic artwork and details.

## How to set it up
1. Open **Admin → Library → Libraries**.
2. Click **Add Library** and choose the **Media Type** (Movies, TV Shows, Music, etc.).
3. Enter a **Library Name** as it should appear to users in the navigation bar.
4. Add one or more **Folder Paths** pointing to your media directories on disk.
5. Configure **Scan & Metadata Options**:
   - **Real-time Folder Watching**: Automatically detect newly added or removed files.
   - **Preferred Metadata Language & Country**: Controls localized titles, synopses, and ratings.
   - **Artwork & NFO Handling**: Choose whether to prefer local NFO/artwork files or fetch from online providers.
6. Click **Save**, then run an initial **Scan Library** to index all existing files.

## Best Practices
- Keep Movies, TV Shows, and Music in separate root directories and separate libraries for accurate matching.
- Follow standard naming conventions (e.g., `Movie Name (Year)/Movie Name (Year).mkv` or `Show Name/Season 01/Show Name - S01E01.mkv`).
- Avoid pointing two libraries at overlapping directories to prevent duplicate entries.
