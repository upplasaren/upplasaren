# Bygger Chrome-tillägget: kopierar extension/ och lägger in röstmotorn ur template.html (samma uttal som webbappen).
import base64, gzip, json, pathlib, re, shutil, sys, zipfile
H = pathlib.Path(__file__).parent; R = H.parent; NM = R / 'node_modules'
SRC = R / 'extension'; OUT = R / 'extension-dist'
ver = json.loads((SRC / 'manifest.json').read_text())['version']
dist = OUT / 'upplasaren-chrome'
shutil.rmtree(dist, ignore_errors=True); dist.mkdir(parents=True)
for f in SRC.iterdir():
    if f.is_file(): shutil.copy(f, dist / f.name)
eng = dist / 'engine'; eng.mkdir()
shutil.copy(NM / 'onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', eng / 'ort.wasm')
shutil.copy(NM / '@diffusionstudio/piper-wasm/build/piper_phonemize.wasm', eng / 'piper_phonemize.wasm')
shutil.copy(H / 'espeak.data', eng / 'espeak.data')
(eng / 'lex.json').write_bytes(gzip.decompress(base64.b64decode((H / 'lex.json.gz.b64').read_text())))
t = (H / 'template.html').read_text()
m = re.search(r'<script type="text/plain" id="worker-src">(.*?)</script>', t, re.S); assert m
worker = (H / 'ort.classic.js').read_text() + '\n(function(){\n' + (H / 'phonemize.js').read_text() + \
    '\nself.createPiperPhonemize = createPiperPhonemize;\n})();\n' + m.group(1)
(eng / 'worker.js').write_text(worker)
# ikoner: blå ruta med en högtalare och ljudvågor
from PIL import Image, ImageDraw
def icon(n):
    S = 512; im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([16, 16, S - 16, S - 16], radius=110, fill=(37, 99, 235, 255))
    W = (255, 255, 255, 255)
    d.rectangle([110, 205, 185, 307], fill=W)
    d.polygon([(185, 205), (275, 130), (275, 382), (185, 307)], fill=W)
    for r, w in ((70, 30), (130, 30)):
        d.arc([300 - r, 256 - r, 300 + r, 256 + r], start=-50, end=50, fill=W, width=w)
    return im.resize((n, n), Image.LANCZOS)
(dist / 'icons').mkdir()
for n in (16, 32, 48, 128): icon(n).save(dist / 'icons' / f'{n}.png')
# Bara för tester: --test-site http://localhost:8765/ byter röstsajten mot en lokal server (ingen zip)
if '--test-site' in sys.argv:
    site = sys.argv[sys.argv.index('--test-site') + 1]
    for f, a, b in (('offscreen.js', 'https://upplasaren.pages.dev/', site), ('manifest.json', 'https://upplasaren.pages.dev', site.rstrip('/'))):
        p2 = dist / f; p2.write_text(p2.read_text().replace(a, b))
    # teströsterna (låtsasröst) ersätter de inbyggda summorna, bara i testbygget
    if '--test-voices' in sys.argv:
        import hashlib
        vd = pathlib.Path(sys.argv[sys.argv.index('--test-voices') + 1])
        pins = {v['key']: {'size': v['size'], 'sha256': v['sha256'], 'cfgSha256': hashlib.sha256((vd.parent / v['config']).read_bytes()).hexdigest()}
                for v in json.loads((vd / 'manifest.json').read_text())}
        p3 = dist / 'offscreen.js'; t3 = p3.read_text()
        t3, n = re.subn(r'const PINNED = \{.*?\n\};', 'const PINNED = ' + json.dumps(pins) + ';', t3, flags=re.S); assert n == 1
        p3.write_text(t3)
    print('testbygge', dist); sys.exit()
z = OUT / f'upplasaren-chrome-{ver}.zip'
with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for f in sorted(dist.rglob('*')):
        if f.is_file(): zf.write(f, f.relative_to(dist))
print(dist, '|', z, round(z.stat().st_size / 1e6, 1), 'MB')
