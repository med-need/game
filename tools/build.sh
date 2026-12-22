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
  --loader:.webp=dataurl --log-level=warning --outfile="$tmp/bundle.js"
if grep -qi '</script' "$tmp/bundle.js"; then echo "bundle contains </script" >&2; exit 1; fi
{
  # fonts and the pictures of the first screen (@img:name@) are inlined as data: URIs, so the page never waits for a third-party server
  node -e '
    const fs = require("fs"), face = (file, range) => `@font-face{font-family:"Roboto Condensed";font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(`src/fonts/roboto-condensed-${file}-wght-normal.woff2`, "base64")}) format("woff2");unicode-range:${range}}`;
    const css = face("cyrillic", "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116") + "\n" + face("latin", "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD");
    process.stdout.write(fs.readFileSync("src/00-head.html", "utf8").replace("/*@FONTS@*/", () => css)
      .replace(/@img:([\w.-]+)@/g, (_, f) => `data:image/${f.split(".").pop()};base64,${fs.readFileSync("src/img/" + f, "base64")}`));'
  printf '<script>\n'
  cat "$tmp/bundle.js"
  printf '</script>\n</body>\n</html>\n'
} > index.html
echo "built index.html ($(wc -c < index.html) bytes)"
