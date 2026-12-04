# Audio & Video Calls

## What it is
**Audio & Video Calls** configures peer-to-peer and relayed **WebRTC** voice and video calling between Flixer users, including **STUN** and **TURN** relay servers.

## Prerequisites
- **STUN** works for most home/office networks; a **TURN** server (such as `coturn`) is strongly recommended so users behind strict corporate firewalls or symmetric NATs can still connect reliably.

## How to set it up
1. Open **Admin → Communications → Audio & Video Calls**.
2. Enable **Audio & Video Calling**.
3. Add one or more **STUN Server URLs** (e.g., `stun:stun.l.google.com:19302`).
4. Add your **TURN Server URL(s)** (`turn:` / `turns:`) along with the **Username** and **Credential / Shared Secret**.
5. Save your settings and place a test call between two devices on different networks (e.g., Wi-Fi and cellular).
