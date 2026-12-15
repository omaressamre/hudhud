#!/usr/bin/env bash
# Runs the whole test suite.
#   quick (CI):   tests/run-all.sh            → syntax, locales, unit tests that need no media, go vet + build
#   full (local): tests/run-all.sh --full     → + browser end-to-end tests with Chrome, ffmpeg and fixtures
# Full mode needs: google-chrome, python3 + playwright, ffmpeg/ffprobe, Go, and the media fixtures in
# HH_SITE (defaults to tests/.fixtures/site; generate them with tests/fixtures/gen.sh --full, ~20 s).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
pass() { printf '\033[32m✓ %s\033[0m\n' "$1"; }

# 1) locales are in sync with scripts/strings.mjs
cp -r extension/_locales /tmp/hh-locales-before
node scripts/gen-locales.mjs >/dev/null
diff -r /tmp/hh-locales-before extension/_locales >/dev/null || { echo "locales out of date: run node scripts/gen-locales.mjs"; rm -rf /tmp/hh-locales-before; exit 1; }
rm -rf /tmp/hh-locales-before
pass "locales"

# 2) every JS file parses, manifest is valid JSON
# (checked as .mjs: for a plain .js, node falls back between script and module parsing and can miss errors)
for f in $(find extension -name '*.js' -not -path '*/node_modules/*'); do cp "$f" /tmp/hh-syntax.mjs; node --check /tmp/hh-syntax.mjs || { echo "syntax error in $f"; exit 1; }; done
python3 -c 'import json;json.load(open("extension/manifest.json"))'
pass "syntax"

# 3) unit tests that don't need media fixtures
node tests/unit.mjs
pass "unit"

# 4) helper
( cd helper && go test -race ./... && go vet ./... && GOOS=windows go vet ./... && GOOS=darwin go vet ./... && go build -o /tmp/hhhost/hudhud-helper . )
pass "helper"

[[ "${1:-}" == "--full" ]] || exit 0

# 5) full: media unit tests + end-to-end in Chrome
export HH_HOST=/tmp/hhhost/hudhud-helper
cp tests/fakebin/yt-dlp tests/fakebin/sample.mp4 /tmp/hhhost/ && chmod +x /tmp/hhhost/yt-dlp
node tests/test.mjs
pass "media unit"
SITE="${HH_SITE:-$ROOT/tests/.fixtures/site}"
python3 tests/serve.py "$SITE" 8765 >/tmp/hh-serve.log 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
sleep 1
python3 tests/isoseg.py
# the install and one-click-update tests need a fresh install from the built Linux bundle
if ls dist/hudhud-v*-linux.zip >/dev/null 2>&1; then
  for h in fh2 fh4; do
    rm -rf "/tmp/$h" "/tmp/inst-$h"; mkdir -p "/tmp/$h" "/tmp/inst-$h"
    unzip -q "$(ls dist/hudhud-v*-linux.zip | tail -1)" -d "/tmp/inst-$h"
    ( cd "$(dirname "$(find "/tmp/inst-$h" -name install.sh | head -1)")" && env -u XDG_CONFIG_HOME -u XDG_DATA_HOME HOME="/tmp/$h" bash install.sh </dev/null >"/tmp/inst-$h.log" 2>&1 ) \
      || { echo "install into /tmp/$h failed:"; tail -25 "/tmp/inst-$h.log"; }
  done
  python3 tests/e2e_check.py
else
  echo "(no dist/ bundle: skipping the install tests e2e9/e2e10; run scripts/build.sh first)"
  python3 tests/e2e_check.py $(ls tests | grep -E '^e2e[0-9]*\.py$' | sed 's/\.py$//' | grep -vx 'e2e9\|e2e10')
fi
pass "e2e"
