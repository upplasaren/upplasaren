// Fonemiserar ord med exakt samma espeak (WebAssembly) som sidan använder. Läser JSON-lista på stdin, skriver JSON-lista.
const fs = require('fs'), path = require('path');
const create = require(path.join(__dirname, 'phonemize.js'));
const data = fs.readFileSync(path.join(__dirname, 'espeak.data'));
const wasm = fs.readFileSync(path.join(__dirname, '..', 'node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.wasm'));
const words = JSON.parse(fs.readFileSync(0, 'utf8'));
async function batch(list) {
  const lines = [];
  const m = await create({wasmBinary: wasm, getPreloadedPackage: () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
                          print: d => lines.push(JSON.parse(d).phoneme_ids), printErr: () => {}});
  try { m.callMain(['-l', 'sv', '--input', JSON.stringify(list.map(text => ({text}))), '--espeak_data', '/espeak-ng-data']); } catch (e) {}
  if (lines.length !== list.length) throw new Error('fel antal: ' + lines.length + ' / ' + list.length);
  return lines;
}
(async () => {
  const out = [];
  for (let i = 0; i < words.length; i += 300) out.push(...await batch(words.slice(i, i + 300)));
  process.stdout.write(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(1); });
