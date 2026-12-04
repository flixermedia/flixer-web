# Metadata Providers & Subtitles

## What it is
**Metadata Providers** controls where Flixer fetches rich catalog details—titles, overviews, release dates, genres, cast & crew, posters, backdrops, ratings, and external subtitles.

Flixer supports multiple specialized providers, including **TMDb**, **TVDb**, **AniDB**, **OMDb**, **AudioDB**, **Discogs**, **Fanart.tv**, **LRCLIB**, **TheIntroDB**, and **OpenSubtitles**.

## How to set it up
1. Open **Admin → Providers → Metadata Providers**.
2. Review the list of providers for **Movies / TV**, **Anime**, **Music**, **Artwork**, and **Subtitles**.
3. Click **Configure** on any provider you want to enable:
   - Each provider modal includes a built-in **Setup Guide** showing where to register and generate an API key (or username/password for OpenSubtitles).
   - Paste your credentials and click **Verify / Save** to test them immediately.
4. Set **Provider Priority Order** so Flixer knows which source to prefer when multiple providers return data.
5. Under **Subtitles**, configure preferred subtitle languages and whether missing subtitles should be fetched automatically.

## Best Practices
- Configure at least **TMDb** (movies/TV) and **TVDb** or **AniDB** (series/anime) for the most complete metadata coverage.
- Add **Fanart.tv** for high-resolution logos, clearart, and disc artwork.
- If you hit rate limits during a massive initial scan, space out refreshes or ensure your API keys belong to the correct tier.
