# Trailer Cache

## What it is
**Trailer Cache** downloads and caches movie and TV show trailers locally on your server so trailers start instantaneously on web, mobile, and TV clients without relying on slow or blocked third-party video embeds.

## How to set it up
1. Open **Admin → Providers → Trailer Cache**.
2. Toggle **Enable Trailer Caching** on.
3. Set the **Cache Directory** (use a volume with adequate space) and **Maximum Cache Size / Retention Policy**.
4. Choose preferred **Video Resolution** (e.g., 1080p) and whether to pre-fetch trailers during library scans or cache them on first play.
5. Save your settings. You can inspect current cache usage or purge cached trailers from this panel at any time.

## Troubleshooting
- Ensure the server has outbound network access and `yt-dlp` / FFmpeg dependencies available if your deployment uses external trailer extraction.
