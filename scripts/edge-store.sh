#!/usr/bin/env bash
# The package for the Microsoft Edge Add-ons store: the extension folder alone, without the "key"
# (the store gives Hudhud its own id). Not part of the GitHub release. Output: dist/hudhud-vX.Y.Z-edge-store.zip
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="$(python3 -c 'import json;print(json.load(open("extension/manifest.json"))["version"])')"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
cp -R extension "$tmp/ext"
rm -f "$tmp/ext/fonts/README.md" "$tmp/ext/hudhud-install.json"
python3 - "$tmp/ext/manifest.json" <<'PY'
import json, sys
p = sys.argv[1]; m = json.load(open(p, encoding='utf-8'))
m.pop('key', None)
assert 'hudhud_test_bridge' not in m, 'test build'
json.dump(m, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
PY
cp LICENSE TRADEMARKS.md "$tmp/ext/"
mkdir -p dist
out="$PWD/dist/hudhud-v$VERSION-edge-store.zip"
rm -f "$out"
( cd "$tmp/ext" && zip -qr "$out" . )
echo "$out"
