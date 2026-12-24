#!/bin/bash
# Double-click this on a Mac to host Pax Pamir. It needs nothing installed: if
# Node.js is missing, it gets its own copy, which touches nothing else.
set -e
cd "$(dirname "$0")"

# A copy made with git brings itself up to date. Offline, it plays as it is.
if [ -d .git ] && [ -z "$PAX_PAMIR_UPDATED" ]; then
  echo "Looking for a newer version..."
  GIT_TERMINAL_PROMPT=0 git -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=10 \
    pull --ff-only --quiet 2>/dev/null || echo "Playing the version you have."
  PAX_PAMIR_UPDATED=1 exec "./Play Pax Pamir.command" "$@"
fi

VERSION=v24.24.0
KEEP="$HOME/Library/Application Support/Pax Pamir"

good() {
  "$1" -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 13) ? 0 : 1)' 2>/dev/null
}
NODE=
for candidate in "$(command -v node || true)" /opt/homebrew/bin/node /usr/local/bin/node "$KEEP/node-$VERSION/bin/node"; do
  if [ -n "$candidate" ] && good "$candidate"; then NODE="$candidate"; break; fi
done

if [ -z "$NODE" ]; then
  if [ "$(uname -m)" = arm64 ]; then
    CHIP=arm64 SUM=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14
  else
    CHIP=x64 SUM=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272
  fi
  echo "Getting Node.js, once (about 50 MB)..."
  mkdir -p "$KEEP/node-$VERSION"
  FILE="$KEEP/node.tar.gz"
  curl -fL --progress-bar -o "$FILE" "https://nodejs.org/dist/$VERSION/node-$VERSION-darwin-$CHIP.tar.gz"
  echo "$SUM  $FILE" | shasum -a 256 -c - >/dev/null || { echo "The download was damaged. Try again."; rm "$FILE"; exit 1; }
  tar -xzf "$FILE" --strip-components 1 -C "$KEEP/node-$VERSION"
  rm "$FILE"
  NODE="$KEEP/node-$VERSION/bin/node"
fi
exec "$NODE" --disable-warning=ExperimentalWarning scripts/play.js "$@"
