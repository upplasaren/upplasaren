#!/usr/bin/env bash
# Bygger index.html. Kräver Node och Python 3 (pip install piper-tts för uttalsordlistan).
set -euo pipefail
cd "$(dirname "$0")/.."
npm ci
python3 build/prune.py      # espeak-data: bara svenska
python3 build/mkort.py      # ONNX Runtime som vanligt skript
python3 build/mklex.py      # uttalsordlista (jämförs mot espeak)
python3 build/build.py      # bakar ihop allt till index.html
