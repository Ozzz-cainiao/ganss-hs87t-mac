#!/bin/sh
set -eu
cd "$(dirname "$0")"
app="build/HS87T Reader.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
plutil -lint Info.plist
cp Info.plist "$app/Contents/"
cp GM108-LICENSE.txt NOTICE.md "$app/Contents/Resources/"
xcrun clang -arch arm64 -arch x86_64 -Wall -Wextra -Werror -O2 -mmacosx-version-min=12.0 -fobjc-arc \
    -framework Cocoa -framework IOKit App.m Reader.m Device.m Protocol.c -o "$app/Contents/MacOS/HS87TReader"
codesign --force --sign - --options runtime --timestamp=none "$app"
codesign --verify --strict "$app"
