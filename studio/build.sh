#!/bin/sh
set -eu
cd "$(dirname "$0")"
app="../build/HS87T Studio.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/ui"
plutil -lint Info.plist
cp Info.plist "$app/Contents/"
cp ../GM108-LICENSE.txt ../NOTICE.md "$app/Contents/Resources/"
cp ui/*.js ui/index.html ui/style.css "$app/Contents/Resources/ui/"
xcrun clang -arch arm64 -arch x86_64 -Wall -Wextra -Werror -O2 -mmacosx-version-min=13.0 -fobjc-arc \
    -framework Cocoa -framework IOKit -framework WebKit App.m Hardware.m Studio.c ../Device.m ../Protocol.c \
    -o "$app/Contents/MacOS/HS87TStudio"
codesign --force --sign - --options runtime --timestamp=none "$app"
codesign --verify --strict "$app"
