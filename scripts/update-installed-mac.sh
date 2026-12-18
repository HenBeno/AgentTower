#!/bin/sh
# Replaces /Applications/Agent Tower.app with the freshly built DMG (dev machine helper).
# Usage: scripts/update-installed-mac.sh   (picks the DMG for this Mac's CPU)
set -eu
cd "$(dirname "$0")/.."
ARCH=$(uname -m)
case "$ARCH" in arm64) DMG=release/installers/Agent-Tower-0.1.0-mac-arm64.dmg ;; *) DMG=release/installers/Agent-Tower-0.1.0-mac-x64.dmg ;; esac
APP="/Applications/Agent Tower.app"
[ -f "$DMG" ] || { echo "missing $DMG"; exit 1; }

osascript -e 'quit app "Agent Tower"' >/dev/null 2>&1 || true
sleep 2
MOUNT=$(mktemp -d /tmp/agent-tower-dmg.XXXXXX)
hdiutil attach "$DMG" -nobrowse -quiet -mountpoint "$MOUNT"
trap 'hdiutil detach "$MOUNT" -quiet >/dev/null 2>&1 || true; rmdir "$MOUNT" 2>/dev/null || true' EXIT
rm -rf "$APP"
cp -R "$MOUNT/Agent Tower.app" "$APP"
xattr -cr "$APP"
open "$APP"
echo TOWER-UPDATED
