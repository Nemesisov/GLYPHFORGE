#!/usr/bin/env bash
# Runs GLYPHFORGE in your browser (Chrome / Chromium / Edge recommended for WebGPU).
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js 22 or newer is missing (https://nodejs.org or nvm)."; exit 1; }
[ -d node_modules ] || npm ci
npm run dev -- --open
