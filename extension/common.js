// Delat mellan knappens ruta (popup) och inställningssidan
const $ = id => document.getElementById(id);
const bg = m => chrome.runtime.sendMessage({to: 'bg', ...m}).then(r => r || {ok: false}).catch(e => ({ok: false, error: String(e.message || e)}));
const off = msg => bg({cmd: 'off', msg});
const LABELS = {nst: 'NST', lisa: 'Lisa', alma: 'Alma'};
const QUALITY = {x_low: 'enklare ljud', low: 'enklare ljud', high: 'bättre ljud'};
const voiceLabel = v => (LABELS[v.name] || v.name) + (QUALITY[v.quality] ? ' · ' + QUALITY[v.quality] : '');
const mb = n => n ? Math.max(1, Math.round(n / 1e6)) + ' MB' : 'ca 60 MB';
const fmtRate = v => (Number(v) || 1).toFixed(2).replace('.', ',') + '×';
async function settings() { return Object.assign({voice: '', rate: 1, userLex: []}, await chrome.storage.local.get(['voice', 'rate', 'userLex'])); }
