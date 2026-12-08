import base64, gzip, pathlib
H = pathlib.Path(__file__).parent
NM = H.parent / 'node_modules'
gz = lambda p: base64.b64encode(gzip.compress(pathlib.Path(p).read_bytes(), 9, mtime=0)).decode()
raw = lambda p: base64.b64encode(pathlib.Path(p).read_bytes()).decode()
ph_js = (H / 'phonemize.js').read_text()
assert '</script' not in ph_js.lower() and '<!--' not in ph_js   # får inte kunna avsluta eller "kommentera bort" skriptblocket
t = (H / 'template.html').read_text()
parts = {
    '%%ORT_JS%%': raw(H / 'ort.classic.js'),
    '%%ORT_WASM_GZ%%': gz(NM / 'onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'),
    '%%PH_WASM_GZ%%': gz(NM / '@diffusionstudio/piper-wasm/build/piper_phonemize.wasm'),
    '%%ESPEAK_GZ%%': gz(H / 'espeak.data'),
    '%%PH_JS%%': ph_js,
    '%%LEX_GZ%%': (H / 'lex.json.gz.b64').read_text(),
    '%%PDF_GZ%%': gz(NM / 'pdfjs-dist/build/pdf.min.mjs'),
    '%%PDFW_GZ%%': gz(NM / 'pdfjs-dist/build/pdf.worker.min.mjs'),
    '%%LAME_GZ%%': gz(NM / 'lamejs/lame.min.js'),
}
import json, urllib.parse, sys
sys.path.insert(0, str(H)); import sitepages
cfg = json.loads((H / 'config.json').read_text())
# '<' skrivs som JSON-kod så att ett värde i config.json aldrig kan avsluta skriptblocket (t.ex. '</script>')
parts['%%APP_HEAD%%'] = sitepages.app_head()   # titel, beskrivning och JSON-LD (samma beskrivning som textsidorna)
parts['%%CONFIG%%'] = json.dumps(cfg, ensure_ascii=False).replace('<', chr(92) + 'u003c')
parts['%%CSP_EXTRA%%'] = (' ' + '{0.scheme}://{0.netloc}'.format(urllib.parse.urlparse(cfg['statsUrl']))) if cfg.get('statsUrl') else ''
import re
# adressen hamnar i sidans säkerhetspolicy: bara en ren https-värd släpps in
assert not parts['%%CSP_EXTRA%%'] or re.fullmatch(r' https://[A-Za-z0-9.-]+(:\d+)?', parts['%%CSP_EXTRA%%']), 'statsUrl i config.json måste vara en https-adress'
for k, v in parts.items():
    assert t.count(k) == 1, k
    t = t.replace(k, v)
out = H.parent / 'index.html'
out.write_text(t)
print(out, round(out.stat().st_size / 1e6, 1), 'MB')
