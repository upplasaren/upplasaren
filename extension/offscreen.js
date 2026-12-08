// Röstmotorns dokument: osynligt, körs i tillägget. Gör om meningar till tal och spelar upp dem.
// Samma motor och samma uttal som webbappen (worker.js byggs från build/template.html).
const SITE = 'https://upplasaren.pages.dev/';
const DEFAULT_VOICE = 'sv_SE-nst-medium';
// Felsökning: de senaste händelserna (ingen text sparas här, bara vad som hände)
const LOG = []; const note = s => { LOG.push(new Date().toISOString().slice(11, 23) + ' ' + s); if (LOG.length > 60) LOG.shift(); };
addEventListener('error', e => note('fel: ' + e.message)); addEventListener('unhandledrejection', e => note('fel: ' + (e.reason && e.reason.message || e.reason)));

// ---------- motorn ----------
let workerP = null, msgId = 0; const pending = new Map();
function engine() {
  if (!workerP) workerP = (async () => {
    const get = async f => new Uint8Array(await (await fetch(chrome.runtime.getURL('engine/' + f))).arrayBuffer());
    const [ortWasm, phWasm, espeak, lex] = await Promise.all([get('ort.wasm'), get('piper_phonemize.wasm'), get('espeak.data'), get('lex.json')]);
    const w = new Worker('engine/worker.js');
    w.onmessage = e => { const m = e.data, p = pending.get(m.id); if (!p) return; pending.delete(m.id); m.ok ? p.res(m) : p.rej(new Error(m.error)); };
    w.onerror = e => { note('motorfel'); pending.forEach(p => p.rej(new Error('Röstmotorn stannade'))); pending.clear(); workerP = null; loadedVoice = null; try { w.terminate(); } catch (x) {} };
    const call = (msg, transfer) => new Promise((res, rej) => { const id = ++msgId; pending.set(id, {res, rej}); w.postMessage({...msg, id}, transfer || []); });
    await call({type: 'init', ortWasm, phWasm, espeak, lex}, [ortWasm.buffer, phWasm.buffer, lex.buffer]);
    return {call};
  })().catch(e => { workerP = null; throw e; });
  return workerP;
}

// ---------- röster: sparas i tilläggets egen databas ----------
const DB = new Promise((res, rej) => {
  const r = indexedDB.open('upplasaren', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('voices');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const dbOp = (mode, fn) => DB.then(db => new Promise((res, rej) => {
  const tx = db.transaction('voices', mode); const req = fn(tx.objectStore('voices'));
  tx.oncomplete = () => res(req && req.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('Det gick inte att spara (är disken full?)'));
}));
const dbGet = k => dbOp('readonly', s => s.get(k));
const dbPut = (k, v) => dbOp('readwrite', s => s.put(v, k));
const dbDel = k => dbOp('readwrite', s => s.delete(k));
const dbKeys = () => dbOp('readonly', s => s.getAllKeys());

// Röstlistan kommer från webbplatsen och kontrolleras hårt: bara kända fält, rimliga storlekar, sökvägar på samma webbplats
// och alltid en kontrollsumma (sha256). En lista som inte stämmer används inte alls.
const MB = 1024 * 1024, MAX_VOICES = 24, MAX_PARTS = 16, MAX_PART = 64 * MB, MAX_VOICE = 200 * MB, MAX_JSON = 1 * MB;
const okKey = s => typeof s === 'string' && /^[A-Za-z0-9][\w.-]{0,63}$/.test(s);
const okPath = s => typeof s === 'string' && s.length <= 200 && /^[\w\/.-]+$/.test(s) && !s.includes('..') && !s.includes('//') && !s.startsWith('/');
const okSize = (n, max) => Number.isInteger(n) && n > 0 && n <= max;
const okStr = (s, n) => typeof s === 'string' && s.length <= n;
// Rösterna som tillägget litar på, inbyggda vid bygget. Summorna är kontrollerade mot både upplasaren.pages.dev och Hugging Face
// (rhasspy/piper-voices) den 8 dec 2026. Även om någon tog över webbplatsen kan den inte lura i tillägget en annan röst.
// Ny röst = ny version av tillägget.
const PINNED = {
  'sv_SE-nst-medium': {size: 63104526, sha256: 'df011f56825a59dd1efc080c38a65a1ef70407e60f63050e9246f43a3d7e471e', cfgSha256: 'd45dd74cbb4eca58694bf04a97e243044092476f28a55ae26424f0653086980a'},
  'sv_SE-alma-medium': {size: 63434611, sha256: 'f75455eb6afeb1db9e2905d5bd7e4115afcd3710e0d399b6a40981766d32fedc', cfgSha256: '6924380892f769afa92fc6b28ff91d558690d7fb4e3ef8cbf821cefadc8f38fe'},
  'sv_SE-lisa-medium': {size: 63511038, sha256: '94cae912b31d6e9140d3f5160f1815951588600c7a9e43d539ba1e81a110d131', cfgSha256: '51e48b65d7427aee9e8e736b370ff4fe6e3e45e47a56e5d8819647b7076ffb0a'},
};
const sha256hex = async u => [...new Uint8Array(await crypto.subtle.digest('SHA-256', u))].map(b => b.toString(16).padStart(2, '0')).join('');
function voiceList(l) {
  if (!Array.isArray(l) || !l.length || l.length > MAX_VOICES) return null;
  const out = [], seen = new Set();
  for (const v of l) {
    if (!v || !okKey(v.key) || seen.has(v.key) || !okStr(v.name, 40) || !okPath(v.config)) return null;
    if (typeof v.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(v.sha256)) return null;
    if (!Array.isArray(v.parts) || !v.parts.length || v.parts.length > MAX_PARTS) return null;
    let total = 0; const parts = [];
    for (const q of v.parts) { if (!q || !okPath(q.url) || !okSize(q.size, MAX_PART)) return null; total += q.size; parts.push({url: q.url, size: q.size}); }
    if (total > MAX_VOICE || (v.size !== undefined && v.size !== total)) return null;
    const pin = PINNED[v.key];
    if (!pin || pin.size !== total || pin.sha256 !== v.sha256.toLowerCase()) continue;   // okänd eller ändrad röst: visas inte
    seen.add(v.key);
    out.push({key: v.key, name: v.name, quality: okStr(v.quality, 20) ? v.quality : '', config: v.config, size: total, sha256: v.sha256.toLowerCase(), parts});
  }
  return out.length ? out : null;
}
const netError = e => e && e.name === 'TypeError' ? 'ingen kontakt med webbplatsen – kontrollera internet' : String(e && e.message || e);
// Hämtar en fil från röstwebbplatsen, aldrig mer än max byte, och ger upp om inget kommer på 30 sekunder
async function fetchBytes(path, max, onProgress) {
  const ac = new AbortController(); let idle = 0, why = '';
  const arm = () => { clearTimeout(idle); idle = setTimeout(() => { why = 'det tog för lång tid'; ac.abort(); }, 30000); };
  arm();
  try {
    const r = await fetch(SITE + path, {credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error', signal: ac.signal});
    if (!r.ok) throw new Error('webbplatsen svarade med fel ' + r.status);
    const rd = r.body.getReader(); const parts = []; let got = 0;
    for (;;) {
      const {done, value} = await rd.read(); if (done) break;
      got += value.length;
      if (got > max) { why = 'filen var större än väntat'; ac.abort(); break; }
      parts.push(value); arm(); if (onProgress) onProgress(got);
    }
    if (why) throw new Error(why);
    const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  } catch (e) { throw new Error(why || netError(e)); } finally { clearTimeout(idle); }
}
const fetchJson = async path => JSON.parse(new TextDecoder().decode(await fetchBytes(path, MAX_JSON)));

let catalog = null, catalogP = null, catalogFailed = 0;
function getCatalog() {
  if (catalog) return Promise.resolve(catalog);
  if (!catalogP) catalogP = (async () => {
    if (Date.now() - catalogFailed > 15000) {
      try {
        const list = voiceList(await fetchJson('voices/manifest.json'));
        if (list) { catalog = list; await dbPut('__catalog', list).catch(() => {}); return list; }
        note('röstlistan godkändes inte');
      } catch (e) { note('röstlistan kunde inte hämtas'); }
      catalogFailed = Date.now();
    }
    // utan internet: använd den sparade listan (och försök igen senare)
    return voiceList(await dbGet('__catalog').catch(() => null)) || [];
  })().finally(() => { catalogP = null; });
  return catalogP;
}
const voiceKeys = async () => (await dbKeys()).filter(k => okKey(k) && !String(k).startsWith('__'));
// En röst som redan är hämtad används direkt – då behövs inget internet alls när något läses upp
async function pickVoice(wanted) {
  const have = await voiceKeys();
  if (okKey(wanted) && have.includes(wanted)) return wanted;
  if (okKey(wanted) && (await getCatalog()).some(v => v.key === wanted)) return wanted;
  return have.includes(DEFAULT_VOICE) ? DEFAULT_VOICE : (have[0] || DEFAULT_VOICE);
}

const downloads = new Map(); let download = null;   // {key, frac, promise, error}; download = den senaste (visas i rutan)
function downloadVoice(key) {
  const cur = downloads.get(key);
  if (cur && !cur.error) return cur;
  const d = {key, frac: 0, error: null};
  d.promise = (async () => {
    const meta = okKey(key) && (await getCatalog()).find(v => v.key === key);
    if (!meta) throw new Error('rösten finns inte i listan (ingen internetanslutning?)');
    const pin = PINNED[key];
    const cfgBytes = await fetchBytes(meta.config, MAX_JSON);
    if (!pin || await sha256hex(cfgBytes) !== pin.cfgSha256) throw new Error('röstens inställningar var skadade');
    const cfg = JSON.parse(new TextDecoder().decode(cfgBytes));
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error('röstens inställningar var skadade');
    const onnx = new Uint8Array(meta.size); let got = 0;
    for (const part of meta.parts) {
      const c = await fetchBytes(part.url, part.size, n => { d.frac = Math.min(0.99, (got + n) / meta.size); });
      if (c.length !== part.size) throw new Error('filen var ofullständig');
      onnx.set(c, got); got += c.length;
    }
    // exakt samma röst som på webbplatsen
    if (await sha256hex(onnx) !== pin.sha256) throw new Error('rösten var skadad');
    await dbPut(key, {cfg, onnx}); d.frac = 1;
  })().catch(e => { d.error = String(e && e.message || e); note('nedladdning misslyckades'); throw e; }).finally(() => { if (!d.error) downloads.delete(key); });
  d.promise.catch(() => {});
  downloads.set(key, d); download = d;
  return d;
}

// Bara en röst laddas åt gången, och samma röst laddas aldrig två gånger samtidigt
let loadedVoice = null, loading = null, voiceQ = Promise.resolve();
function useVoice(key, onPrep) {
  if (loadedVoice === key && !loading) return Promise.resolve();
  if (loading && loading.key === key) { if (onPrep) loading.cbs.add(onPrep); return loading.p; }
  const L = {key, cbs: new Set(onPrep ? [onPrep] : [])};
  L.p = voiceQ.catch(() => {}).then(async () => {
    if (loadedVoice === key) return;
    const eng = await engine();
    let rec = await dbGet(key);
    if (!rec) {
      const d = downloadVoice(key);
      const t = setInterval(() => L.cbs.forEach(cb => cb(d.frac)), 400);
      try { await d.promise; } finally { clearInterval(t); }
      rec = await dbGet(key);
    }
    if (!rec || !(rec.onnx instanceof Uint8Array) || !rec.cfg) throw new Error('rösten saknas');
    loadedVoice = null; note('laddar röst ' + key);
    await eng.call({type: 'voice', onnx: rec.onnx, cfg: rec.cfg}, [rec.onnx.buffer]);
    loadedVoice = key;
  }).finally(() => { if (loading === L) loading = null; });
  loading = L; voiceQ = L.p;
  return L.p;
}

// ---------- uppläsning ----------
let ctx = null, src = null, run = 0, seekT = 0;
let job = null;   // {tabId, jid, sentences, idx, rate, userLex, voice, paused, cache: Map}
// Händelser till sidan innehåller aldrig text – bara vilken mening (nummer) som spelas
const emit = (j, ev, extra) => { if (j && j.jid) chrome.runtime.sendMessage({to: 'bg', cmd: 'ev', jid: j.jid, tabId: j.tabId, ev, ...extra}).catch(() => {}); };
const clampRate = v => Math.min(1.6, Math.max(0.6, Number(v) || 1));
const within = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

function synthOne(j, i) {
  let p = j.cache.get(i);
  if (!p) {
    p = engine().then(eng => eng.call({type: 'synth', text: j.sentences[i], userLex: j.userLex, rate: j.rate}));
    p.catch(() => {});
    j.cache.set(i, p);
    for (const k of j.cache.keys()) if (k < i - 1 || k > i + 3) j.cache.delete(k);   // håll minnet nere i långa texter
  }
  return p;
}
function toBuffer(r) {
  const pcm = r.pcm; let peak = 0;
  for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]));
  const gain = peak > 0.01 ? Math.min(1 / peak, 4) * 0.95 : 1;
  const b = ctx.createBuffer(1, pcm.length, r.sr); const d = b.getChannelData(0);
  for (let i = 0; i < pcm.length; i++) d[i] = pcm[i] * gain;
  return b;
}
function halt() { run++; clearTimeout(seekT); if (src) { try { src.onended = null; src.stop(); } catch (e) {} src = null; } }
function fail(j, message) { note('avbruten: ' + message); emit(j, 'error', {fatal: true, message}); if (job === j) job = null; }

async function play(j, from) {
  halt(); const my = run; job = j; j.idx = from; note('spela från ' + from + ' av ' + j.sentences.length);
  try {
    ctx = ctx || new AudioContext();
    if (j.paused) { if (ctx.state === 'running') await ctx.suspend(); }
    else if (ctx.state !== 'running') await within(ctx.resume(), 5000, 'ljudet');
  } catch (e) { if (my === run) fail(j, 'Ljudet kunde inte startas. Kontrollera datorns ljud och försök igen.'); return; }
  if (my !== run) return;
  try {
    await useVoice(j.voice, f => { if (my === run) emit(j, 'prep', {frac: f}); });
  } catch (e) { if (my === run) fail(j, 'Rösten kunde inte hämtas: ' + (e.message || e)); return; }
  note('röst klar: ' + j.voice + ', ljud: ' + ctx.state);
  if (my !== run) return;
  let fails = 0, played = 0;
  for (let i = from; i < j.sentences.length; i++) {
    let r, buf = null;
    try { r = await synthOne(j, i); if (r.pcm && r.pcm.length) buf = toBuffer(r); }
    catch (e) {
      if (my !== run) return;
      note('syntesfel i mening ' + i); j.cache.delete(i);
      if (++fails >= 3) { fail(j, 'Röstmotorn kunde inte läsa texten. Försök igen.'); return; }
      emit(j, 'error', {message: 'En mening kunde inte läsas och hoppades över.', i}); continue;
    }
    if (my !== run) return;
    if (!buf) continue;                                    // inget ljud att spela (t.ex. bara tecken)
    fails = 0; played++;
    note('mening ' + i + ' klar, ' + buf.duration.toFixed(2) + ' s');
    synthOne(j, i + 1 < j.sentences.length ? i + 1 : i); if (i + 2 < j.sentences.length) synthOne(j, i + 2);   // nästa meningar räknas ut medan den här spelas
    j.idx = i;
    await new Promise(res => {
      src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
      src.onended = () => { src = null; note('spelad ' + i); res(); };
      emit(j, 'sent', {i, dur: buf.duration, n: j.sentences.length, paused: ctx.state !== 'running'});
      src.start();
    });
    if (my !== run) return;
  }
  if (job === j) job = null;
  if (!played && fails) { emit(j, 'error', {fatal: true, message: 'Röstmotorn kunde inte läsa texten. Försök igen.'}); return; }
  emit(j, 'done');
}
// Hoppa till en annan mening eller byt hastighet: vänta ett ögonblick så att många snabba klick bara ger ett enda arbete åt röstmotorn
function seek(j, to) {
  halt(); j.idx = to; emit(j, 'pos', {i: to, n: j.sentences.length});
  seekT = setTimeout(() => { if (job === j) play(j, j.idx); }, 180);
}
const newJob = (m, sentences, voice) => ({tabId: m.tabId, jid: m.jid, sentences, idx: 0, rate: clampRate(m.rate), userLex: Array.isArray(m.userLex) ? m.userLex : [], voice, paused: !!m.paused, cache: new Map()});

// Röstmotorn lyder bara bakgrunden – inte webbsidor, inte skript på webbsidor och inte andra tillägg
const BG_URL = chrome.runtime.getURL('background.js');
// (bakgrunden är en service worker: den har varken flik, ram eller dokument-id, till skillnad från alla sidor och sidskript)
const fromBg = s => !!s && s.id === chrome.runtime.id && !s.tab && s.documentId === undefined && s.frameId === undefined && (s.url === undefined || s.url === BG_URL);

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || m.to !== 'off') return;
  if (!fromBg(sender)) { note('avvisat meddelande'); reply({ok: false}); return; }
  (async () => {
    switch (m.cmd) {
      case 'speak': {
        if (!Array.isArray(m.sentences) || !m.sentences.length) return {ok: false};
        const voice = await pickVoice(m.voice);
        const j = newJob(m, m.sentences.map(String), voice);
        play(j, Math.max(0, Math.min(Number(m.start) || 0, j.sentences.length - 1)));
        return {ok: true};
      }
      case 'stop': halt(); job = null; if (ctx && ctx.state === 'suspended') await ctx.resume().catch(() => {}); return {ok: true};
      case 'ctl': {
        const j = job;
        if (!j || !ctx || (m.jid && j.jid !== m.jid)) return {ok: false, lost: true};   // t.ex. om röstmotorns dokument har startats om
        if (m.op === 'ping') return {ok: true, idx: j.idx};
        if (m.op === 'pause') { j.paused = true; await ctx.suspend(); emit(j, 'paused'); }
        else if (m.op === 'resume') {
          j.paused = false; await ctx.resume();
          emit(j, 'resumed');
          if (j.restart) { j.restart = false; play(j, j.idx); }
        } else if (m.op === 'next' || m.op === 'prev') {
          const to = j.idx + (m.op === 'next' ? 1 : -1);
          if (to >= 0 && to < j.sentences.length) { j.paused = false; j.restart = false; seek(j, to); }
        } else if (m.op === 'rate') {
          j.rate = clampRate(m.value); j.cache = new Map();
          if (j.paused) { halt(); j.restart = true; } else seek(j, j.idx);      // pausad: byt hastighet men börja inte läsa
        } else return {ok: false};
        return {ok: true};
      }
      case 'log': return {ok: true, log: LOG};
      case 'status': {
        const cat = await getCatalog(), have = await voiceKeys();
        return {ok: true, catalog: cat.map(v => ({key: v.key, name: v.name, quality: v.quality, size: v.size})), have, voice: await pickVoice(m.voice),
          download: download && {key: download.key, frac: download.frac, error: download.error}, reading: !!job};
      }
      case 'download': if (!okKey(m.key)) return {ok: false}; downloadVoice(m.key); return {ok: true};
      case 'delete': if (!okKey(m.key)) return {ok: false}; await dbDel(m.key); if (loadedVoice === m.key) loadedVoice = null; return {ok: true};
      case 'preview': {           // provlyssna rösten i inställningarna
        const voice = await pickVoice(m.key || m.voice);
        play(newJob({tabId: -2, rate: m.rate, userLex: m.userLex}, [typeof m.text === 'string' && m.text ? m.text : 'Hej! Så här låter jag när jag läser upp din text.'], voice), 0);
        return {ok: true};
      }
    }
    return {ok: false};
  })().then(reply, e => reply({ok: false, error: String(e && e.message || e)}));
  return true;
});
