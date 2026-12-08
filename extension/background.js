// Bakgrunden: kopplar ihop webbsidan, knappen i verktygsfältet, högerklicksmenyn och röstmotorn.
// Texten går bara mellan delar av tillägget i den här webbläsaren – den skickas aldrig ut på nätet.
importScripts('split.js');

const DEFAULTS = {voice: '', rate: 1, userLex: []};
const clampRate = v => Math.min(1.6, Math.max(0.6, Number(v) || 1));
const getSettings = async () => {
  const s = Object.assign({}, DEFAULTS, await chrome.storage.local.get(['voice', 'rate', 'userLex']));
  s.rate = clampRate(s.rate); if (!Array.isArray(s.userLex)) s.userLex = []; if (typeof s.voice !== 'string') s.voice = '';
  return s;
};
// Inställningarna (bl.a. uttalslistan, som kan innehålla namn) ska bara kunna läsas av tilläggets egna sidor, inte av skript på webbsidor
try { chrome.storage.local.setAccessLevel({accessLevel: 'TRUSTED_CONTEXTS'}).catch(() => {}); } catch (e) {}

const EXT_ORIGIN = chrome.runtime.getURL('');
const OFF_URL = chrome.runtime.getURL('offscreen.html');

// ---------- röstmotorns dokument (osynligt, spelar upp ljudet) ----------
let creating = null;
const hasOffscreen = async () => (await chrome.runtime.getContexts({contextTypes: ['OFFSCREEN_DOCUMENT']})).length > 0;
async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  if (!creating) creating = chrome.offscreen.createDocument({
    url: 'offscreen.html', reasons: ['AUDIO_PLAYBACK', 'WORKERS'],
    justification: 'Svensk talsyntes som körs lokalt och spelar upp den markerade texten.',
  }).finally(() => { creating = null; });
  try { await creating; } catch (e) { if (!(await hasOffscreen())) throw e; }   // två som skapar samtidigt: den ena får fel, men dokumentet finns
}
async function toOff(msg) {
  for (let i = 0; i < 25; i++) {          // dokumentet kan behöva ett ögonblick innan det lyssnar
    try {
      await ensureOffscreen();
      const r = await chrome.runtime.sendMessage({to: 'off', ...msg}); if (r !== undefined && r !== null) return r;
    } catch (e) {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('Röstmotorn svarar inte. Starta om webbläsaren och försök igen.');
}

// ---------- vilken flik som läser ----------
// reading: {tabId, jid, docId} – tabId -1 betyder uppläsning utan spelare (sidor där tillägg inte får köras)
const setJob = async job => chrome.storage.session.set({reading: job || null});
const getJob = async () => (await chrome.storage.session.get('reading')).reading || null;
const getReading = async () => { const j = await getJob(); return j ? j.tabId : null; };
const toTab = (job, ev) => {
  if (!job || job.tabId < 0) return;
  // bara till sidans huvudram, och bara till det dokument som startade uppläsningen (inte en ny sida i samma flik)
  chrome.tabs.sendMessage(job.tabId, ev, job.docId ? {documentId: job.docId} : {frameId: 0}).catch(() => {});
};

async function stopAll() {
  const job = await getJob();
  await chrome.storage.session.set({reading: null, armed: null});
  try { if (job || await hasOffscreen()) await toOff({cmd: 'stop'}); } catch (e) {}
  toTab(job, {ev: 'done'});
}

// Fel som inte kan visas på sidan (t.ex. Chromes egna sidor): utropstecken på knappen, och texten visas när rutan öppnas
async function showError(tab, error) {
  await chrome.storage.session.set({lastError: {tabId: tab.id, error, t: Date.now()}});
  try {
    await chrome.action.setBadgeBackgroundColor({color: '#B91C1C'});
    await chrome.action.setBadgeText({tabId: tab.id, text: '!'});
    await chrome.action.setTitle({tabId: tab.id, title: 'Uppläsaren: ' + error});
  } catch (e) {}
}
async function clearError(tabId) {
  await chrome.storage.session.remove('lastError');
  try { await chrome.action.setBadgeText({tabId, text: ''}); await chrome.action.setTitle({tabId, title: 'Uppläsaren'}); } catch (e) {}
}

const NO_ACCESS = 'Den här sidan går inte att läsa upp direkt. Markera texten, högerklicka och välj ”Läs upp markerad text”, eller kopiera texten till Uppläsaren.';
const inTab = (tabId, msg) => chrome.tabs.sendMessage(tabId, msg, {frameId: 0});

// Startar uppläsning i en flik. mode: 'selection' | 'page' | 'auto'
async function startInTab(tab, mode, fallbackText) {
  if (!tab || typeof tab.id !== 'number') return {ok: false, error: 'Ingen flik'};
  mode = mode === 'page' || mode === 'selection' ? mode : 'auto';
  const prev = await getReading();
  if (prev !== null && prev !== tab.id) await stopAll();
  let reached = false, r = null;
  try {
    let alive = false;
    try { const p = await inTab(tab.id, {ev: 'ping'}); alive = !!(p && p.ok); } catch (e) {}
    if (!alive) {
      await chrome.scripting.insertCSS({target: {tabId: tab.id}, files: ['content.css']});
      await chrome.scripting.executeScript({target: {tabId: tab.id}, files: ['split.js', 'content.js']});
    }
    await chrome.storage.session.set({armed: tab.id});      // bara den här fliken får nu skicka text till röstmotorn
    r = await inTab(tab.id, {ev: 'start', mode, rate: (await getSettings()).rate, quiet: !!fallbackText});
    reached = true;
  } catch (e) { /* sidor där tillägg inte får köras (t.ex. Chromes egna sidor och PDF-visaren) */ }
  try {
    if (r && r.ok) { await clearError(tab.id); return {ok: true}; }
    // Markerad text som sidans skript inte kommer åt (t.ex. i en inbäddad ram eller en PDF): läs den utan markering
    if (fallbackText) { const p = await speakPlain(fallbackText, reached ? tab : null); if (p.ok) await clearError(tab.id); else if (!reached) await showError(tab, p.error); return p; }
    await chrome.storage.session.set({armed: null});
    const error = reached ? ((r && r.error) || 'Hittade ingen text att läsa.') : NO_ACCESS;
    if (!reached) await showError(tab, error);              // annars har sidans spelare redan visat felet
    return {ok: false, error};
  } catch (e) {
    const error = String(e && e.message || e);
    if (reached) inTab(tab.id, {ev: 'error', fatal: true, message: error}).catch(() => {}); else await showError(tab, error);
    return {ok: false, error};
  }
}
async function speakPlain(text, tab) {
  text = String(text || '').slice(0, MAX_CHARS);
  const parts = globalThis.UplSplit.sentences(text).map(s => text.slice(s.p, s.end).replace(/\s+/g, ' ').trim());
  if (!parts.length) return {ok: false, error: 'Hittade ingen text att läsa.'};
  let tabId = -1;
  if (tab) { try { const r = await inTab(tab.id, {ev: 'plain', rate: (await getSettings()).rate}); if (r && r.ok) tabId = tab.id; } catch (e) {} }
  return speak(tabId, parts, 0, null);
}
const MAX_SENT = 100000, MAX_CHARS = 5e6;
function cleanSentences(list) {
  if (!Array.isArray(list) || !list.length || list.length > MAX_SENT) return null;
  let total = 0;
  for (const s of list) { if (typeof s !== 'string' || s.length > 2000) return null; total += s.length; }
  return total <= MAX_CHARS ? list : null;
}
async function speak(tabId, sentences, start, docId, paused) {
  sentences = cleanSentences(sentences);
  if (!sentences) return {ok: false, error: 'Texten är för lång för att läsas upp på en gång. Markera en mindre del.'};
  const s = await getSettings();
  const jid = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  await chrome.storage.session.set({reading: {tabId, jid, docId: docId || null}, armed: null});
  try {
    return await toOff({cmd: 'speak', tabId, jid, sentences, start: Number.isInteger(start) ? start : 0, paused: !!paused, voice: s.voice, rate: s.rate, userLex: s.userLex});
  } catch (e) { await setJob(null); throw e; }
}

// ---------- meddelanden ----------
// Vem som skickar avgör vad som är tillåtet: webbsidans skript får bara styra sin egen uppläsning,
// händelser tas bara emot från röstmotorns dokument och allt annat bara från tilläggets egna sidor.
function who(sender) {
  if (!sender || sender.id !== chrome.runtime.id) return null;
  const url = sender.url || '';
  if (url === OFF_URL) return sender.tab ? null : 'off';
  if (url.startsWith(EXT_ORIGIN)) return 'ui';
  if (sender.tab && typeof sender.tab.id === 'number' && sender.frameId === 0) return 'page';
  return null;
}
const CTL_OPS = new Set(['pause', 'resume', 'next', 'prev', 'rate', 'stop', 'ping']);
const OFF_CMDS = new Set(['status', 'download', 'delete', 'preview']);

async function control(m, job) {
  if (!CTL_OPS.has(m.op)) return {ok: false};
  if (m.op === 'stop') { await stopAll(); return {ok: true}; }
  let value;
  if (m.op === 'rate') { value = clampRate(m.value); await chrome.storage.local.set({rate: value}); }
  if (!job) return {ok: false};
  const r = await toOff({cmd: 'ctl', op: m.op, value, jid: job.jid});
  if (m.op === 'rate') toTab(job, {ev: 'rate', value});
  return r;
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || m.to !== 'bg') return;
  const from = who(sender);
  if (!from) { reply({ok: false}); return; }
  (async () => {
    if (from === 'off') {                                // händelser från röstmotorn → webbsidan
      if (m.cmd !== 'ev' || typeof m.ev !== 'string') return {ok: false};
      const job = await getJob();
      if (!job || m.jid !== job.jid) return {ok: true};    // hör till en uppläsning som redan är avslutad eller ersatt
      if (m.ev === 'done' || (m.ev === 'error' && m.fatal)) await setJob(null);
      const {to, cmd, tabId, jid, ...ev} = m; toTab(job, ev);
      return {ok: true};
    }
    if (from === 'page') {                               // från spelaren på webbsidan
      const tabId = sender.tab.id, job = await getJob();
      const mine = !!job && job.tabId === tabId;
      if (m.cmd === 'speak') {
        const armed = (await chrome.storage.session.get('armed')).armed;
        if (!mine && armed !== tabId) return {ok: false, error: 'Uppläsningen startades inte härifrån.'};
        return speak(tabId, m.sentences, m.start, sender.documentId, m.paused);
      }
      if (m.cmd === 'ctl') return mine ? control(m, job) : {ok: false, gone: true};
      return {ok: false};
    }
    switch (m.cmd) {                                     // från knappens ruta och inställningssidan
      case 'read': {
        let tab = null;
        if (Number.isInteger(m.tabId)) tab = await chrome.tabs.get(m.tabId).catch(() => null);
        if (!tab) [tab] = await chrome.tabs.query({active: true, lastFocusedWindow: true});
        return tab ? startInTab(tab, m.mode) : {ok: false, error: 'Ingen flik'};
      }
      case 'ctl': return control(m, await getJob());
      case 'stop': await stopAll(); return {ok: true};
      case 'state': {
        const s = await chrome.storage.session.get(['reading', 'lastError']);
        const le = s.lastError && Date.now() - s.lastError.t < 120000 ? s.lastError : null;
        return {reading: s.reading ? s.reading.tabId : null, lastError: le};
      }
      case 'seen': if (Number.isInteger(m.tabId)) await clearError(m.tabId); return {ok: true};
      case 'off': {                                      // röster och provlyssning
        const q = m.msg || {};
        if (!OFF_CMDS.has(q.cmd)) return {ok: false};
        const s = await getSettings();
        if (q.cmd === 'preview') {                       // provlyssning tar över ljudet: avsluta sidans uppläsning ordentligt
          if (await getJob()) await stopAll();
          return toOff({cmd: 'preview', key: q.key, text: typeof q.text === 'string' ? q.text.slice(0, 300) : undefined,
            rate: clampRate(q.rate ?? s.rate), userLex: Array.isArray(q.userLex) ? q.userLex.slice(0, 10) : s.userLex, voice: s.voice});
        }
        return toOff({cmd: q.cmd, key: typeof q.key === 'string' ? q.key : undefined, voice: s.voice});
      }
    }
    return {ok: false};
  })().then(reply, e => reply({ok: false, error: String(e && e.message || e)}));
  return true;
});

// ---------- högerklicksmeny och kortkommandon ----------
function menus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({id: 'sel', title: 'Läs upp markerad text', contexts: ['selection']});
    chrome.contextMenus.create({id: 'page', title: 'Läs upp sidan', contexts: ['page']});
  });
}
chrome.runtime.onInstalled.addListener(d => {
  menus();
  if (d.reason === 'install') chrome.tabs.create({url: 'options.html?valkommen=1'});
});
chrome.runtime.onStartup.addListener(menus);
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab) return;
  if (info.menuItemId === 'sel') startInTab(tab, 'selection', info.selectionText);
  else if (info.menuItemId === 'page') startInTab(tab, 'page');
});
chrome.commands.onCommand.addListener(async (cmd, tab) => {
  if (cmd === 'stop') return stopAll();
  if (cmd === 'read-selection') {
    tab = tab || (await chrome.tabs.query({active: true, lastFocusedWindow: true}))[0];
    if (tab) startInTab(tab, 'auto');
  }
});
// Fliken stängs eller laddas om: sluta läsa
chrome.tabs.onRemoved.addListener(async id => { if (id === await getReading()) stopAll(); });
chrome.tabs.onUpdated.addListener(async (id, ch) => { if (ch.status === 'loading' && id === await getReading()) stopAll(); });
