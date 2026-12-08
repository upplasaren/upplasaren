"""Körs av Cloudflare Pages vid bygget: hämtar de svenska Piper-rösterna och delar dem i bitar under 25 MiB.
Användning: python3 build/fetch_voices.py dist/voices"""
import json, sys, pathlib, urllib.request, hashlib
HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/'
VOICES = ['sv_SE-nst-medium', 'sv_SE-alma-medium']   # NST först = standardröst. Lisa är borttagen: modellkortet anger inte vilken data den tränades på
PART = 20 * 1024 * 1024
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
get = lambda url: urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'upplasaren-build'}), timeout=300).read()
catalog = json.loads(get(HF + 'voices.json'))
def checked(key, path, files):
    """Hämtar en fil och stoppar bygget om den inte stämmer med kontrollsumman (och storleken) i voices.json."""
    data = get(HF + path)
    meta = files.get(path) or {}
    md5 = meta.get('md5_digest')
    if not md5:
        sys.exit(f'{key}: voices.json saknar kontrollsumma för {path}')
    if hashlib.md5(data).hexdigest() != md5 or ('size_bytes' in meta and len(data) != meta['size_bytes']):
        sys.exit(f'{key}: {path} stämmer inte med voices.json (fel kontrollsumma eller storlek)')
    return data
manifest = []
for key in VOICES:
    info = catalog.get(key)
    if not info:
        print('saknas i katalogen:', key); continue
    onnx_path = next(p for p in info['files'] if p.endswith('.onnx'))
    data = checked(key, onnx_path, info['files'])
    (out / f'{key}.onnx.json').write_bytes(checked(key, onnx_path + '.json', info['files']))
    parts = []
    for i in range(0, len(data), PART):
        name = f'{key}.onnx.part{i // PART}'
        (out / name).write_bytes(data[i:i + PART])
        parts.append({'url': f'voices/{name}', 'size': len(data[i:i + PART])})
    manifest.append({'key': key, 'name': info['name'], 'quality': info['quality'], 'size': len(data),
                     'sha256': hashlib.sha256(data).hexdigest(),
                     'config': f'voices/{key}.onnx.json', 'parts': parts})
    print(f'{key}: {len(data) // 1024 // 1024} MB i {len(parts)} delar, sha256 {manifest[-1]["sha256"]}')
if not manifest or manifest[0]['key'] != VOICES[0]:
    sys.exit('Standardrösten kunde inte hämtas: bygget stoppas så att webbplatsen inte läggs ut utan röst')
(out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1))
