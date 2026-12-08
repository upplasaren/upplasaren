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
    w.onerror = e => { pending.forEach(p => p.rej(new Error(e.message || 'Röstmotorn stannade'))); pending.clear(); workerP = null; loadedVoice = null; };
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
  tx.oncomplete = () => res(req && req.result); tx.onerror = () => rej(tx.error);
}));
const dbGet = k => dbOp('readonly', s => s.get(k));
const dbPut = (k, v) => dbOp('readwrite', s => s.put(v, k));
const dbDel = k => dbOp('readwrite', s => s.delete(k));
const dbKeys = () => dbOp('readonly', s => s.getAllKeys());

const okPath = s => typeof s === 'string' && /^[\w\/.-]+$/.test(s) && !s.includes('..') && !s.startsWith('/');
const voiceList = l => Array.isArray(l) && l.length && l.every(v => v && typeof v.key === 'string' && typeof v.name === 'string' && okPath(v.config) &&
  Array.isArray(v.parts) && v.parts.every(q => q && okPath(q.url) && Number.isFinite(q.size))) ? l : null;
let catalog = null;
async function getCatalog() {
  if (catalog) return catalog;
  try {
    const r = await fetch(SITE + 'voices/manifest.json', {credentials: 'omit', cache: 'no-cache'});
    const list = voiceList(await r.json());
    if (list) { catalog = list; await dbPut('__catalog', list); return catalog; }
  } catch (e) { /* offline: använd sparad lista */ }
  catalog = voiceList(await dbGet('__catalog').catch(() => null)) || [];
  return catalog;
}
const voiceKeys = async () => (await dbKeys()).filter(k => !String(k).startsWith('__'));
async function pickVoice(wanted) {
  const have = await voiceKeys(), cat = await getCatalog();
  if (wanted && (have.includes(wanted) || cat.some(v => v.key === wanted))) return wanted;
  return have.includes(DEFAULT_VOICE) ? DEFAULT_VOICE : (have[0] || DEFAULT_VOICE);
}

let download = null;   // {key, frac, promise, error}
async function fetchAll(url, onProgress, expected) {
  const r = await fetch(url, {credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store'});
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const rd = r.body.getReader(); const parts = []; let got = 0;
  for (;;) { const {done, value} = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress(got / (expected || got)); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
function downloadVoice(key) {
  if (download && download.key === key && !download.error) return download.promise;
  const d = {key, frac: 0, error: null};
  d.promise = (async () => {
    const meta = (await getCatalog()).find(v => v.key === key);
    if (!meta) throw new Error('Rösten finns inte (ingen internetanslutning?)');
    const cr = await fetch(SITE + meta.config, {credentials: 'omit', cache: 'no-cache'}); if (!cr.ok) throw new Error('HTTP ' + cr.status);
    const cfg = await cr.json();
    const chunks = []; let got = 0; const total = meta.size || meta.parts.reduce((a, q) => a + q.size, 0);
    for (const part of meta.parts) {
      const c = await fetchAll(SITE + part.url, f => { d.frac = (got + f * part.size) / total; }, part.size);
      if (c.length !== part.size) throw new Error('Ofullständig fil');
      chunks.push(c); got += c.length;
    }
    const onnx = new Uint8Array(got); let o = 0; for (const c of chunks) { onnx.set(c, o); o += c.length; }
    if (meta.sha256) {                       // exakt samma röst som på webbplatsen
      const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', onnx))].map(b => b.toString(16).padStart(2, '0')).join('');
      if (h !== String(meta.sha256).toLowerCase()) throw new Error('rösten var skadad');
    }
    await dbPut(key, {cfg, onnx}); d.frac = 1;
  })().catch(e => { d.error = String(e && e.message || e); throw e; });
  download = d;
  return d.promise;
}

let loadedVoice = null, voiceP = null;
async function useVoice(key, onPrep) {
  if (loadedVoice === key) return;
  const eng = await engine();
  let rec = await dbGet(key);
  if (!rec) {
    const p = downloadVoice(key);
    const t = setInterval(() => onPrep && onPrep(download ? download.frac : 0), 400);
    try { await p; } finally { clearInterval(t); }
    rec = await dbGet(key);
  }
  await eng.call({type: 'voice', onnx: rec.onnx, cfg: rec.cfg}, [rec.onnx.buffer]);
  loadedVoice = key;
}

// ---------- uppläsning ----------
let ctx = null, src = null, run = 0;
let job = null;   // {tabId, sentences, idx, rate, userLex, voice, cache: Map}
const emit = (tabId, ev, extra) => chrome.runtime.sendMessage({to: 'bg', cmd: 'ev', tabId, ev, ...extra}).catch(() => {});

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
function halt() { run++; if (src) { try { src.onended = null; src.stop(); } catch (e) {} src = null; } }

async function play(j, from) {
  halt(); const my = run; job = j; j.idx = from; note('spela från ' + from + ' av ' + j.sentences.length);
  ctx = ctx || new AudioContext();
  if (ctx.state === 'suspended') await ctx.resume();
  try {
    await useVoice(j.voice, f => { if (my === run) emit(j.tabId, 'prep', {frac: f}); });
  } catch (e) { if (my === run) { emit(j.tabId, 'error', {fatal: true, message: 'Rösten kunde inte hämtas: ' + (e.message || e)}); emit(j.tabId, 'done'); job = null; } return; }
  note('röst klar: ' + j.voice + ', ljud: ' + ctx.state);
  if (my !== run) return;
  for (let i = from; i < j.sentences.length; i++) {
    let r;
    try { r = await synthOne(j, i); } catch (e) { note('syntesfel: ' + (e.message || e)); emit(j.tabId, 'error', {message: String(e.message || e), i}); continue; }
    note('mening ' + i + ' klar, ' + (r.pcm.length / r.sr).toFixed(2) + ' s');
    if (my !== run) return;
    synthOne(j, i + 1 < j.sentences.length ? i + 1 : i); if (i + 2 < j.sentences.length) synthOne(j, i + 2);   // nästa meningar räknas ut medan den här spelas
    const buf = toBuffer(r);
    j.idx = i;
    await new Promise(res => {
      src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
      src.onended = () => { src = null; note('spelad ' + i); res(); };
      emit(j.tabId, 'sent', {i, dur: buf.duration, n: j.sentences.length, paused: ctx.state === 'suspended'});
      src.start();
    });
    if (my !== run) return;
  }
  job = null; emit(j.tabId, 'done');
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || m.to !== 'off') return;
  (async () => {
    switch (m.cmd) {
      case 'speak': {
        const voice = await pickVoice(m.voice);
        if (job && job.tabId !== m.tabId) emit(job.tabId, 'done');
        const j = {tabId: m.tabId, sentences: m.sentences, idx: 0, rate: Number(m.rate) || 1, userLex: m.userLex || [], voice, cache: new Map()};
        play(j, Math.max(0, Math.min(m.start || 0, m.sentences.length - 1)));
        return {ok: true};
      }
      case 'stop': halt(); if (ctx && ctx.state === 'suspended') await ctx.resume(); job = null; return {ok: true};
      case 'ctl': {
        if (!job) return {ok: false};
        const j = job;
        if (m.op === 'pause') { await ctx.suspend(); emit(j.tabId, 'paused'); }
        else if (m.op === 'resume') { await ctx.resume(); emit(j.tabId, 'resumed'); }
        else if (m.op === 'next' || m.op === 'prev' || m.op === 'goto') {
          const to = m.op === 'goto' ? m.value : j.idx + (m.op === 'next' ? 1 : -1);
          if (to >= 0 && to < j.sentences.length) { if (ctx.state === 'suspended') await ctx.resume(); play(j, to); }
        } else if (m.op === 'rate') {
          j.rate = Math.min(1.6, Math.max(0.6, Number(m.value) || 1)); j.cache = new Map();
          if (ctx.state === 'suspended') await ctx.resume();
          play(j, j.idx);
        }
        return {ok: true};
      }
      case 'log': return {ok: true, log: LOG};
      case 'status': {
        const cat = await getCatalog(), have = await voiceKeys();
        return {ok: true, catalog: cat.map(v => ({key: v.key, name: v.name, quality: v.quality, size: v.size})), have, voice: await pickVoice(m.voice),
          download: download && {key: download.key, frac: download.frac, error: download.error}, reading: !!job};
      }
      case 'download': downloadVoice(m.key).catch(() => {}); return {ok: true};
      case 'delete': await dbDel(m.key); if (loadedVoice === m.key) loadedVoice = null; return {ok: true};
      case 'preview': {           // provlyssna rösten i inställningarna
        if (job && job.tabId >= 0) emit(job.tabId, 'done');
        const voice = await pickVoice(m.key || m.voice);
        play({tabId: -2, sentences: [m.text || 'Hej! Så här låter jag när jag läser upp din text.'], idx: 0, rate: Number(m.rate) || 1, userLex: m.userLex || [], voice, cache: new Map()}, 0);
        return {ok: true};
      }
    }
    return {ok: false};
  })().then(reply, e => reply({ok: false, error: String(e && e.message || e)}));
  return true;
});
