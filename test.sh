#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build
xcrun clang -std=c11 -Wall -Wextra -Werror -O2 Protocol.c tests/check.c -o build/check
build/check
PYTHONPATH=. python3 -B tests/check_backup.py
xcrun clang -Wall -Wextra -Werror -std=c11 -O2 studio/Studio.c Protocol.c tests/studio.c -o build/studio-test
build/studio-test
node tests/model.cjs
node tests/boot.cjs
node tests/web.cjs
node tests/browser.cjs
swift -module-cache-path build/swift-cache studio/mac_keys.swift --test
xcrun clang -Wall -Wextra -Werror -fobjc-arc -framework Foundation -framework IOKit tests/check_first.m studio/Hardware.m studio/Studio.c Protocol.c Device.m -o build/check-first
build/check-first
