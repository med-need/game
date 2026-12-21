#!/usr/bin/env bash
# Assembles src/* into the single-file game index.html
set -euo pipefail
cd "$(dirname "$0")/.."
{
  cat src/00-head.html
  for f in src/[1-9]*.js; do cat "$f"; echo; done
  printf '</script>\n</body>\n</html>\n'
} > index.html
echo "built index.html ($(wc -c < index.html) bytes)"
