#!/bin/bash
# Builds Huroof on this Mac with Apple's Command Line Tools and makes the disk image and update.json in this folder. Installs nothing.
set -e
cd "$(dirname "$0")"
if ! xcrun --find swiftc >/dev/null 2>&1; then echo "Apple's Command Line Tools are needed. Run:  xcode-select --install"; exit 1; fi
VERSION="$(sed -n 's:.*<key>CFBundleShortVersionString</key><string>\([^<]*\)</string>.*:\1:p' Packaging/Info.plist)"
IMAGE="Huroof v$VERSION.dmg"
python3 source/assemble.py
rm -rf build; APP="build/Huroof.app"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" build/Huroof.iconset
echo "Building for Apple silicon and Intel Macs."
for ARCH in arm64 x86_64; do xcrun swiftc -O -swift-version 5 -target "$ARCH-apple-macos14.0" Mac/*.swift -o "build/Huroof-$ARCH"; done
xcrun lipo -create build/Huroof-arm64 build/Huroof-x86_64 -output "$APP/Contents/MacOS/Huroof"
for S in 16 32 128 256 512; do
  sips -z $S $S Packaging/icon.png --out "build/Huroof.iconset/icon_${S}x${S}.png" >/dev/null
  sips -z $((S*2)) $((S*2)) Packaging/icon.png --out "build/Huroof.iconset/icon_${S}x${S}@2x.png" >/dev/null
done
iconutil -c icns build/Huroof.iconset -o "$APP/Contents/Resources/Huroof.icns"
cp Packaging/Info.plist "$APP/Contents/Info.plist"; cp Huroof.html "$APP/Contents/Resources/Huroof.html"
codesign --force --sign - "$APP"
mkdir build/stage; cp -R "$APP" build/stage/; ln -s /Applications build/stage/Applications; cp "Packaging/How to open Huroof.txt" build/stage/
hdiutil create -volname Huroof -srcfolder build/stage -ov -format UDZO "$IMAGE" >/dev/null
python3 Packaging/describe.py "$IMAGE" "Huroof-v$VERSION.dmg" "$VERSION" "$(plutil -extract LSMinimumSystemVersion raw Packaging/Info.plist)" update.json
echo "Done: $PWD/$IMAGE"
[ -n "$CI" ] || open -R "$IMAGE"
