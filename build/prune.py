import re, json, sys
src='node_modules/@diffusionstudio/piper-wasm/build/'
js=open(src+'piper_phonemize.js').read()
m=re.search(r'loadPackage\((\{"files".*?\})\)',js,re.S)
meta=json.loads(m.group(1)); data=open(src+'piper_phonemize.data','rb').read()
keep=[]; blob=bytearray()
for f in meta['files']:
    n=f['filename']; base=n.split('/')[-1]
    if base.endswith('_dict') and base!='sv_dict': continue
    if '/mbrola_ph/' in n: continue
    chunk=data[f['start']:f['end']]
    keep.append({'filename':n,'start':len(blob),'end':len(blob)+len(chunk)}); blob+=chunk
newmeta={'files':keep,'remote_package_size':len(blob)}
for k,v in meta.items():
    if k not in newmeta: newmeta[k]=v
js2=js[:m.start(1)]+json.dumps(newmeta,separators=(',',':'))+js[m.end(1):]
js2=re.sub(r'var REMOTE_PACKAGE_SIZE=metadata\["remote_package_size"\]','var REMOTE_PACKAGE_SIZE=metadata["remote_package_size"]',js2)
open('build/phonemize.js','w').write(js2); open('build/espeak.data','wb').write(blob)
print(len(keep), len(blob), 'package_uuid' in meta)
