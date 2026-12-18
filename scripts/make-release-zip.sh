#!/bin/sh
# Pack the installers and guides into release/Agent-Tower-<version>.zip for teammates (no __MACOSX, no extended attributes).
set -e
node "$(dirname "$0")/build-guide.js"
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
STAGE=$(mktemp -d)
OUT="$PWD/release/Agent-Tower-$VERSION.zip"
cp release/installers/Agent-Tower-"$VERSION"-mac-arm64.dmg release/installers/Agent-Tower-"$VERSION"-mac-x64.dmg \
   release/installers/Agent-Tower-Setup-"$VERSION"-win-x64.exe INSTALL.md release/README-HE.txt release/GUIDE-HE.html "$STAGE/"
xattr -cr "$STAGE"
rm -f "$OUT"
(cd "$STAGE" && zip -X -q -r "$OUT" .)
rm -r "$STAGE"
unzip -l "$OUT"
ls -lh "$OUT"
