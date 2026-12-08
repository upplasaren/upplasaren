// Bakgrunden: kopplar ihop webbsidan, knappen i verktygsfältet, högerklicksmenyn och röstmotorn.
// Texten går bara mellan delar av tillägget i den här webbläsaren – den skickas aldrig ut på nätet.

const DEFAULTS = {voice: '', rate: 1, userLex: []};
const getSettings = async () => Object.assign({}, DEFAULTS, await chrome.storage.local.get(['voice', 'rate', 'userLex']));

// ---------- röstmotorns dokument (osynligt, spelar upp ljudet) ----------
let creating = null;
async function ensureOffscreen() {
  const ctx = await chrome.runtime.getContexts({contextTypes: ['OFFSCREEN_DOCUMENT']});
  if (ctx.length) return;
  if (!creating) creating = chrome.offscreen.createDocument({
    url: 'offscreen.html', reasons: ['AUDIO_PLAYBACK', 'WORKERS'],
    justification: 'Svensk talsyntes som körs lokalt och spelar upp den markerade texten.',
  }).finally(() => { creating = null; });
  await creating;
}
async function toOff(msg) {
  await ensureOffscreen();
  for (let i = 0; i < 20; i++) {          // dokumentet kan behöva ett ögonblick innan det lyssnar
    try { const r = await chrome.runtime.sendMessage({to: 'off', ...msg}); if (r !== undefined) return r; } catch (e) {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('Röstmotorn svarar inte');
}

// ---------- vilken flik som läser ----------
const setReading = async tabId => chrome.storage.session.set({reading: tabId ?? null});
const getReading = async () => (await chrome.storage.session.get('reading')).reading ?? null;

async function stopAll() {
  const tabId = await getReading();
  await setReading(null);
  try { await toOff({cmd: 'stop'}); } catch (e) {}
  if (tabId !== null && tabId >= 0) chrome.tabs.sendMessage(tabId, {ev: 'done'}).catch(() => {});
}

// Startar uppläsning i en flik. mode: 'selection' | 'page' | 'auto'
async function startInTab(tab, mode, fallbackText) {
  const prev = await getReading();
  if (prev !== null && prev !== tab.id) await stopAll();
  try {
    await chrome.scripting.insertCSS({target: {tabId: tab.id}, files: ['content.css']});
    await chrome.scripting.executeScript({target: {tabId: tab.id}, files: ['split.js', 'content.js']});
    const r = await chrome.tabs.sendMessage(tab.id, {ev: 'start', mode});
    if (r && r.ok) return {ok: true};
    if (fallbackText) return speakPlain(fallbackText);
    return {ok: false, error: (r && r.error) || 'Hittade ingen text att läsa.'};
  } catch (e) {
    // Sidor där tillägg inte får köras (t.ex. Chromes egna sidor och PDF-visaren): läs den markerade texten utan markering
    if (fallbackText) return speakPlain(fallbackText);
    return {ok: false, error: 'Den här sidan går inte att läsa upp direkt. Markera texten, högerklicka och välj ”Läs upp markerad text”, eller kopiera texten till Uppläsaren.'};
  }
}
async function speakPlain(text) {
  const parts = globalThis.UplSplit.sentences(text).map(s => text.slice(s.p, s.end));
  if (!parts.length) return {ok: false, error: 'Hittade ingen text att läsa.'};
  await speak(-1, parts, 0);
  return {ok: true};
}
async function speak(tabId, sentences, start) {
  const s = await getSettings();
  await setReading(tabId);
  return toOff({cmd: 'speak', tabId, sentences, start: start || 0, voice: s.voice, rate: s.rate, userLex: s.userLex});
}

importScripts('split.js');

// ---------- meddelanden ----------
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || m.to !== 'bg') return;
  (async () => {
    const tabId = sender.tab ? sender.tab.id : m.tabId;
    switch (m.cmd) {
      case 'read': {                                     // från knappen i verktygsfältet
        const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
        return tab ? startInTab(tab, m.mode) : {ok: false, error: 'Ingen flik'};
      }
      case 'speak': return speak(tabId, m.sentences, m.start);           // från webbsidan
      case 'ctl': {                                      // paus, hastighet, nästa mening …
        if (m.op === 'stop') { await stopAll(); return {ok: true}; }
        if (m.op === 'rate') await chrome.storage.local.set({rate: m.value});
        return toOff({cmd: 'ctl', op: m.op, value: m.value});
      }
      case 'stop': await stopAll(); return {ok: true};
      case 'state': return {reading: await getReading()};
      case 'off': {                                      // från popup och inställningar: röster
        const s = await getSettings();
        return toOff({...m.msg, voice: m.msg.voice ?? s.voice});
      }
      case 'ev': {                                       // händelser från röstmotorn → webbsidan
        const cur = await getReading();
        if (m.tabId !== cur) return {ok: true};
        if (m.ev === 'done' || (m.ev === 'error' && m.fatal)) await setReading(null);
        if (m.tabId >= 0) { const {to, cmd, ...ev} = m; chrome.tabs.sendMessage(m.tabId, ev).catch(() => {}); }
        return {ok: true};
      }
    }
    return {ok: false};
  })().then(reply, e => reply({ok: false, error: String(e && e.message || e)}));
  return true;
});

// ---------- högerklicksmeny och kortkommandon ----------
chrome.runtime.onInstalled.addListener(d => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({id: 'sel', title: 'Läs upp markerad text', contexts: ['selection']});
    chrome.contextMenus.create({id: 'page', title: 'Läs upp sidan', contexts: ['page']});
  });
  if (d.reason === 'install') chrome.tabs.create({url: 'options.html?valkommen=1'});
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab) return;
  if (info.menuItemId === 'sel') startInTab(tab, 'selection', info.selectionText);
  else if (info.menuItemId === 'page') startInTab(tab, 'page');
});
chrome.commands.onCommand.addListener(async (cmd, tab) => {
  if (cmd === 'stop') return stopAll();
  if (cmd === 'read-selection') {
    tab = tab || (await chrome.tabs.query({active: true, currentWindow: true}))[0];
    if (tab) startInTab(tab, 'auto');
  }
});
// Fliken stängs eller laddas om: sluta läsa
chrome.tabs.onRemoved.addListener(async id => { if (id === await getReading()) stopAll(); });
chrome.tabs.onUpdated.addListener(async (id, ch) => { if (ch.status === 'loading' && id === await getReading()) stopAll(); });
