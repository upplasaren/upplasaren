#!/usr/bin/env bash
# Byggkommando för Cloudflare Pages:  bash build/pages.sh   (utdatamapp: dist)
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist
# På webben hämtas rösterna från den egna webbplatsen, så Hugging Face tas bort ur CSP:n (sidan får bara prata med sin egen värd)
sed -e 's# https://huggingface.co https://\*.huggingface.co https://\*.hf.co##' index.html > dist/index.html
# Vakter: bygget stoppas om CSP:n saknas eller fortfarande släpper fram Hugging Face, eller om sidan inte är inställd på egna röster
csp=$(grep -o -m1 'connect-src[^;"]*' dist/index.html || true)
[ -n "$csp" ] || { echo 'Hittar ingen connect-src i dist/index.html'; exit 1; }
case "$csp" in *huggingface*|*hf.co*) echo 'CSP innehåller fortfarande huggingface'; exit 1 ;; esac
grep -q '"voiceSource": *"self"' dist/index.html || { echo 'index.html är inte byggd med voiceSource "self" (build/config.json)'; exit 1; }
cp build/_headers dist/_headers
cp build/integritet.html dist/integritet.html
python3 build/sitepages.py dist
mkdir -p dist/img && cp build/img/* dist/img/
# Bildläsning (Tesseract, körs i webbläsaren): programmet och den svenska modellen
mkdir -p dist/ocr && cp build/ocr/* dist/ocr/
# Lyssningstest av uttal (noindex, för Fredrik)
mkdir -p dist/lyssningstest && cp -r build/lyssningstest/* dist/lyssningstest/ && rm -f dist/lyssningstest/*/data.json
python3 build/demopages.py dist
# Uppläsaren för webbplatser: knappen och kundernas ljud
mkdir -p dist/webb/s && cat webb/extract.js webb/player.js > dist/webb/lyssna.js
for d in webb/sites/*/; do n=$(basename "$d"); mkdir -p "dist/webb/s/$n"; cp "$d"index.json "$d"*.json "$d"*.mp3 "dist/webb/s/$n/" 2>/dev/null || true; rm -f "dist/webb/s/$n/config.json"; done
python3 build/fetch_voices.py dist/voices
