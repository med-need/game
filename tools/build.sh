#!/usr/bin/env bash
# Assembles src/* into the single-file game index.html.
# Three.js and its addons are bundled inline (no CDN), so the file works
# offline, from file:// and inside sandboxed previews.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -d node_modules/three ] && [ -d node_modules/esbuild ] || npm install --no-audit --no-fund
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
for f in src/[1-9]*.js; do cat "$f"; echo; done > "$tmp/game.js"
cp "$tmp/game.js" src/.entry.tmp.js
trap 'rm -rf "$tmp" src/.entry.tmp.js' EXIT
npx esbuild src/.entry.tmp.js --bundle --format=iife --target=es2020 \
  --minify-whitespace --minify-syntax --legal-comments=none \
  --log-level=warning --outfile="$tmp/bundle.js"
if grep -qi '</script' "$tmp/bundle.js"; then echo "bundle contains </script" >&2; exit 1; fi
{
  cat src/00-head.html
  printf '<script>\n'
  cat "$tmp/bundle.js"
  printf '</script>\n</body>\n</html>\n'
} > index.html
echo "built index.html ($(wc -c < index.html) bytes)"
