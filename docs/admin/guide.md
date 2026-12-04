# Live TV Guide

## What it is
**Live TV Guide** turns Flixer into a live television hub by connecting IPTV playlists (M3U/M3U8) or network tuners with Electronic Programme Guide (EPG / XMLTV) schedule data. Users can browse a grid of channels, see what’s airing now and next, and stream live channels directly.

## Prerequisites
- An **M3U / M3U8** channel playlist URL or file from your IPTV provider or tuner (e.g., HDHomeRun / Threadfin / Dispatcharr).
- An **XMLTV** EPG URL or file containing programme schedules.

## How to set it up
1. Open **Admin → Guide**.
2. Under **Sources / Tuners**, click **Add Source** and enter your M3U playlist URL (or upload a file) and stream/buffer preferences.
3. Under **EPG / XMLTV**, add your XMLTV guide URL and set the refresh interval.
4. Open **Channel Mapping** to review discovered channels, adjust channel numbers/logos, hide unwanted channels, and map each channel to its matching EPG ID.
5. Save your configuration and click **Refresh Guide** to download and parse upcoming programme listings.

## Tips
- If programme times appear shifted by a few hours, check the timezone offset in your XMLTV source or server settings.
- Use channel groups/categories to keep large IPTV playlists organized for users.
