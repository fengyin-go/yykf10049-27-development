#!/usr/bin/env bash
# 打包并运行 W09/K19 端到端核验（不接触 frontend/node_modules 之外的依赖）。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
FRONTEND="$ROOT/../frontend"
OUT="$ROOT/.build"

mkdir -p "$OUT"

"$FRONTEND/node_modules/.bin/esbuild" "$ROOT/e2e-w09.ts" \
  --bundle \
  --platform=node \
  --format=esm \
  --alias:@="$FRONTEND/src" \
  --outfile="$OUT/e2e-w09.mjs" \
  --log-level=warning

node "$ROOT/entry.mjs"
