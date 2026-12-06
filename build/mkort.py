"""Gör om ONNX Runtime Webs ES-modul till ett vanligt skript (moduler i Web Workers fungerar inte från lokala filer)."""
import re, pathlib
H = pathlib.Path(__file__).parent
s = (H.parent / 'node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs').read_text()
s = re.sub(r'//# sourceMappingURL=.*$', '', s.strip()).replace('import.meta.url', 'self.location.href')
m = re.search(r'export\{([^}]*)\};?\s*$', s)
obj = ','.join(f'{b}:{a}' for a, b in (x.strip().split(' as ') for x in m.group(1).split(',')))
(H / 'ort.classic.js').write_text('(function(){\n' + s[:m.start()] + f'self.ort={{{obj}}};' + '\n})();\n')
