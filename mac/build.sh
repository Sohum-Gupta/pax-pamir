#!/bin/bash
# Makes the Mac app. It needs Apple's free command line tools
# (xcode-select --install), and nothing else.
#
#   mac/build.sh                 put Pax Pamir in ~/Applications, ready to use
#   mac/build.sh --update <app>  make that app again if an update changed it
#   mac/build.sh --check         make a separate copy, test it, and remove it
set -euo pipefail
cd "$(dirname "$0")/.."
KEEP="$HOME/Library/Application Support/Pax Pamir"
APP="$HOME/Applications/Pax Pamir.app"
ID=com.github.sohum-gupta.pax-pamir
FLAGS=()

xcode-select -p >/dev/null 2>&1 || {
  echo "Install Apple's command line tools first: xcode-select --install" >&2
  exit 1
}
STAMP="$(git rev-parse HEAD:mac)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
case "${1:-}" in
  --update)
    APP="$2"
    made="$(/usr/libexec/PlistBuddy -c 'Print :PaxPamirSource' "$APP/Contents/Info.plist" 2>/dev/null || true)"
    if [ "$made" = "$STAMP" ]; then exit 0; fi
    ;;
  --check)
    APP="$WORK/Pax Pamir Check.app"
    ID="$ID.check"
    FLAGS=(-D CHECK)
    ;;
  *)
    # The app plays from a clone of its own, which it keeps up to date.
    if [ ! -d "$KEEP/game" ]; then
      mkdir -p "$KEEP"
      git clone "$(git remote get-url origin)" "$KEEP/game"
    fi
    ;;
esac

NEW="$WORK/new.app"
mkdir -p "$NEW/Contents/MacOS" "$NEW/Contents/Resources" "$WORK/icon.iconset"
swiftc -O -target "$(uname -m)-apple-macos13.0" ${FLAGS[@]+"${FLAGS[@]}"} \
  -o "$NEW/Contents/MacOS/Pax Pamir" mac/main.swift mac/check.swift
for size in 16 32 128 256 512; do
  sips -z $size $size mac/icon.png --out "$WORK/icon.iconset/icon_${size}x$size.png" >/dev/null
  sips -z $((size * 2)) $((size * 2)) mac/icon.png \
    --out "$WORK/icon.iconset/icon_${size}x$size@2x.png" >/dev/null
done
iconutil -c icns -o "$NEW/Contents/Resources/icon.icns" "$WORK/icon.iconset"
VERSION="$(sed -n 's/.*"version": "\(.*\)".*/\1/p' package.json)"
cat >"$NEW/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>Pax Pamir</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundleIdentifier</key><string>$ID</string>
  <key>CFBundleName</key><string>Pax Pamir</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.board-games</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>A fan-made table for Pax Pamir: Second Edition, by Cole Wehrle and Wehrlegig Games. Art under CC BY-NC-SA 4.0. Not affiliated with or endorsed by the publisher.</string>
  <key>NSAppTransportSecurity</key>
  <dict><key>NSAllowsArbitraryLoadsInWebContent</key><true/></dict>
  <key>PaxPamirSource</key><string>$STAMP</string>
</dict>
</plist>
PLIST
# Without a signature of some kind an Apple chip will not run it. This one says
# only that it was made on this Mac.
codesign --force --sign - "$NEW" 2>/dev/null

if [ "${1:-}" = --check ]; then
  mv "$NEW" "$APP"
  export PORT="${PORT:-5860}" DATA_DIR="$WORK/data" PAX_PAMIR_GAME="$PWD" PAX_PAMIR_UPDATED=1
  "$APP/Contents/MacOS/Pax Pamir"
  exit
fi
mkdir -p "$(dirname "$APP")"
# An open app keeps running from the old one until it quits.
if [ -e "$APP" ]; then mv "$APP" "$WORK/old.app"; fi
mv "$NEW" "$APP"
echo "Pax Pamir is in $(dirname "$APP")."
