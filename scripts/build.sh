#!/usr/bin/env bash
# Baut dist/app-bundle.json (für Updates) und dist/Overlay-Studio-Windows.zip (zum ersten Installieren).
set -euo pipefail
cd "$(dirname "$0")/.."
ELECTRON_VERSION="${ELECTRON_VERSION:-33.2.1}"
rm -rf dist && mkdir -p dist
node scripts/bundle.js

CACHE="${ELECTRON_CACHE:-.cache}"
mkdir -p "$CACHE"
ZIP="$CACHE/electron-v$ELECTRON_VERSION-win32-x64.zip"
[ -f "$ZIP" ] || curl -fsSL -o "$ZIP" "https://github.com/electron/electron/releases/download/v$ELECTRON_VERSION/electron-v$ELECTRON_VERSION-win32-x64.zip"

W="dist/win/Overlay Studio"
mkdir -p "$W"
unzip -q "$ZIP" -d "$W"
mv "$W/electron.exe" "$W/Overlay Studio.exe"
rm -f "$W/resources/default_app.asar"
cp -r dist/app "$W/resources/app"
cp packaging/SO-GEHTS.txt "$W/SO GEHTS.txt"
(cd dist/win && zip -qr -9 ../Overlay-Studio-Windows.zip "Overlay Studio")

# Installer: eine Setup.exe, die Desktop- und Startmenü-Symbol anlegt
V=$(node -p "require('./app/package.json').version")
if command -v makensis > /dev/null; then
  rm -f "$W/SO GEHTS.txt"
  makensis -V2 -DVER="$V" -DSRC="$PWD/$W" -DOUT="$PWD/dist/Overlay-Studio-Setup.exe" -DICON="$PWD/packaging/icon.ico" packaging/installer.nsi
else
  echo "makensis fehlt, Installer wird übersprungen" >&2
fi
rm -rf dist/win dist/app

# Versionshinweise aus CHANGELOG.md
awk -v v="## $V" '$0==v{f=1;next} /^## /{f=0} f' CHANGELOG.md > dist/notes.md
[ -s dist/notes.md ] || echo "Neue Version $V" > dist/notes.md
ls -la dist
