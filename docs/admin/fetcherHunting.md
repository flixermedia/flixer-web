# Media Automation

Automate missing-media searches, quality upgrades, RSS feed matching, and quality profiles across your libraries.

## Automation Schedules
- **Missing Search**: Periodically searches enabled indexers for missing movies, episodes, tracks, and books up to each domain's **Missing Batch** size.
- **Upgrade Search**: Periodically checks for releases that meet or exceed your **Quality Profile** cutoff and **Custom Format** scores.
- **RSS Sync**: Monitors enabled RSS feeds every 15 minutes and grabs matching releases automatically.
- **Cooldown**: Prevents repeatedly hammering indexers for the same item within the configured cooldown window.
- Click **Edit** on any media type card (`movie`, `series`, `music`, `book`) to adjust its batch sizes and cooldown hours.

## Quality Profiles & Custom Formats
- Click **Quality Profiles** to configure allowed qualities, cutoff targets, and upgrade behavior, or import **TRaSH Guides** Custom Format JSON rules.

## Missing & Wanted Media
- Shows every monitored movie, episode, track, and book that does not yet have a file on disk.
- Filter by category, trigger **Auto Grab**, **Pick Release**, or **Sync Libraries** to refresh missing items from your Flixer Libraries.
