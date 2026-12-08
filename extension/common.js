// Delat mellan knappens ruta (popup) och inställningssidan
const $ = id => document.getElementById(id);
const bg = m => chrome.runtime.sendMessage({to: 'bg', ...m}).catch(e => ({ok: false, error: String(e.message || e)}));
const off = msg => bg({cmd: 'off', msg});
const LABELS = {nst: 'NST', lisa: 'Lisa', alma: 'Alma'};
const voiceLabel = v => (LABELS[v.name] || v.name) + (v.quality && v.quality !== 'medium' ? ' · ' + v.quality : '');
const mb = n => n ? Math.round(n / 1e6) + ' MB' : 'ca 60 MB';
async function settings() { return Object.assign({voice: '', rate: 1, userLex: []}, await chrome.storage.local.get(['voice', 'rate', 'userLex'])); }
