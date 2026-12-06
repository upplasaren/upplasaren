#!/usr/bin/env bash
# Byggkommando för Cloudflare Pages:  bash build/pages.sh   (utdatamapp: dist)
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist
cp index.html dist/index.html
cp build/_headers dist/_headers
python3 build/fetch_voices.py dist/voices
