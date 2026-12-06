"""Körs av Cloudflare Pages vid bygget: hämtar de svenska Piper-rösterna och delar dem i bitar under 25 MiB.
Användning: python3 build/fetch_voices.py dist/voices"""
import json, sys, pathlib, urllib.request
HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/'
VOICES = ['sv_SE-nst-medium', 'sv_SE-alma-medium', 'sv_SE-lisa-medium']   # NST först = standardröst
PART = 20 * 1024 * 1024
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
get = lambda url: urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'upplasaren-build'}), timeout=300).read()
catalog = json.loads(get(HF + 'voices.json'))
manifest = []
for key in VOICES:
    info = catalog.get(key)
    if not info:
        print('saknas i katalogen:', key); continue
    onnx_path = next(p for p in info['files'] if p.endswith('.onnx'))
    data = get(HF + onnx_path)
    (out / f'{key}.onnx.json').write_bytes(get(HF + onnx_path + '.json'))
    parts = []
    for i in range(0, len(data), PART):
        name = f'{key}.onnx.part{i // PART}'
        (out / name).write_bytes(data[i:i + PART])
        parts.append({'url': f'voices/{name}', 'size': len(data[i:i + PART])})
    manifest.append({'key': key, 'name': info['name'], 'quality': info['quality'], 'size': len(data),
                     'config': f'voices/{key}.onnx.json', 'parts': parts})
    print(f'{key}: {len(data) // 1024 // 1024} MB i {len(parts)} delar')
(out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1))
