#!/bin/bash
# Tries a real update on a Mac: the app in $1 (a copy) replaces itself with a made-up version 99, and must refuse a damaged one.
set -e
cd "$(dirname "$0")/.."
ROOM="$(mktemp -d)"; HOME_APP="$ROOM/Applications/Huroof.app"; INFO="$HOME_APP/Contents/Info.plist"; mkdir -p "$ROOM/Applications" "$ROOM/next" "$ROOM/bad" tried
ditto "$1" "$HOME_APP"; ditto "$1" "$ROOM/next/Huroof.app"
version() { plutil -extract CFBundleShortVersionString raw "$INFO"; }
limit() { perl -e 'alarm shift; exec @ARGV' "$@"; }
WAS="$(version)"
plutil -replace CFBundleShortVersionString -string 99.0 "$ROOM/next/Huroof.app/Contents/Info.plist"; codesign --force --sign - "$ROOM/next/Huroof.app"
hdiutil create -volname Huroof -srcfolder "$ROOM/next" -format UDZO "$ROOM/Huroof-v99.0.dmg" >/dev/null
python3 Packaging/describe.py "$ROOM/Huroof-v99.0.dmg" Huroof-v99.0.dmg 99.0 14.0 "$ROOM/update.json"

echo "1. The real update.json of this version is understood, and nothing is offered"
set +e; SAID="$(limit 60 "$HOME_APP/Contents/MacOS/Huroof" --self-test-update "$PWD/update.json" "$ROOM/x.png" ask)"; set -e
echo "$SAID"; [[ "$SAID" == *"newest version"* ]]

echo "2. A damaged download is refused"
cp "$ROOM/update.json" "$ROOM/bad/"; cp "$ROOM/Huroof-v99.0.dmg" "$ROOM/bad/"; printf x | dd of="$ROOM/bad/Huroof-v99.0.dmg" bs=1 seek=200000 conv=notrunc 2>/dev/null
set +e; SAID="$(limit 60 "$HOME_APP/Contents/MacOS/Huroof" --self-test-update "$ROOM/bad/update.json" "$ROOM/x.png" ask)"; set -e
echo "$SAID"; [[ "$SAID" == *"could not be downloaded"* ]]; [ "$(version)" = "$WAS" ]

echo "3. A good one is offered by itself, installed, and opened again"
limit 90 "$HOME_APP/Contents/MacOS/Huroof" --self-test-update "$ROOM/update.json" "$PWD/tried/update.png"
[ "$(version)" = 99.0 ]; codesign --verify --deep --strict "$HOME_APP"
for i in $(seq 1 40); do pgrep -f "$HOME_APP/Contents/MacOS/Huroof" >/dev/null && break; sleep 0.5; done
PID="$(pgrep -f "$HOME_APP/Contents/MacOS/Huroof")"; echo "version $(version) is running as $PID"; [ "$(ls -A "$ROOM/Applications")" = Huroof.app ]
sleep 2; kill "$PID"; sleep 1

echo "4. The batch from before the update is still there"
limit 60 "$HOME_APP/Contents/MacOS/Huroof" --self-test Test/pages.pdf "$ROOM/n.zip" "$PWD/tried/updated.png" continue
echo "UPDATE TEST PASSED"
