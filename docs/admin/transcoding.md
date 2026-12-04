# Transcoding

## What it is
**Transcoding** controls how Flixer’s media pipeline converts video, audio, and subtitles when a client device cannot direct-play the original file—or when bandwidth limits require adaptive bitrate (ABR / HLS) streaming.

Properly configuring hardware acceleration dramatically reduces CPU usage and enables multiple simultaneous 4K/HDR streams.

## Prerequisites
- **FFmpeg** installed on the server (bundled in official Docker images).
- For hardware acceleration: compatible GPU drivers and device pass-through (e.g., `/dev/dri` for Intel/AMD VAAPI/QSV, NVIDIA Container Toolkit for NVENC).

## How to set it up
1. Open **Admin → Library → Transcoding**.
2. Select your **Hardware Acceleration** backend:
   - **None (Software)**: Uses CPU (`libx264` / `libx265`). Reliable, but CPU-intensive.
   - **VAAPI / QSV**: Best for Intel Quick Sync and AMD GPUs on Linux.
   - **NVENC**: Best for NVIDIA GPUs.
   - **VideoToolbox**: For macOS Apple Silicon / Intel Macs.
3. Verify the **FFmpeg / FFprobe Paths** and configure the **Transcode Temp Directory** (ideally on fast SSD/NVMe storage or `/dev/shm` with sufficient space).
4. Configure **Tone Mapping** (for HDR-to-SDR conversion on non-HDR displays), **Thread Limits**, **HLS Segment Duration**, and **Default Quality / Bitrate Caps**.
5. Save your settings and start a stream on a client that forces transcoding (by lowering playback quality) to verify smooth playback and GPU utilization on the Dashboard.

## Troubleshooting
- **Playback fails immediately when transcoding**: Check **Admin → Logging** for FFmpeg exit errors, verify the temp directory is writable, and confirm the selected hardware device is accessible to the Flixer user.
