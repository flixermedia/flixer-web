#!/usr/bin/env bash
# Builds flixer-web_<version>_all.deb from dist/ and version.json.
# Usage: ./deploy/deb/build-deb.sh <version> [output_dir]
set -euo pipefail

VERSION="${1:?Usage: $0 <version> [output_dir]}"
OUT_DIR="${2:-dist-deb}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

PKG_DIR="$STAGE/flixer-web_${VERSION}_all"
mkdir -p "$PKG_DIR/DEBIAN" "$PKG_DIR/usr/share/flixer/web"

cp -a "$ROOT/dist/." "$PKG_DIR/usr/share/flixer/web/"
printf '{"version":"%s"}' "$VERSION" >"$PKG_DIR/usr/share/flixer/web/version.json"

cat <<EOF >"$PKG_DIR/DEBIAN/control"
Package: flixer-web
Version: ${VERSION}
Section: web
Priority: optional
Architecture: all
Maintainer: Flixer Media <hello@flixer.dev>
Description: Flixer web frontend static assets
 Static SPA bundle served by Nginx for the Flixer media server.
EOF

mkdir -p "$OUT_DIR"
dpkg-deb --build --root-owner-group "$PKG_DIR" "$OUT_DIR/flixer-web_${VERSION}_all.deb"
