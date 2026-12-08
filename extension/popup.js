let st = null, poll = 0, tries = 0, shown = '';
const activeTab = async () => (await chrome.tabs.query({active: true, currentWindow: true}))[0] || null;
async function refresh() {
  clearTimeout(poll);
  st = await off({cmd: 'status'});
  const s = await settings();
  const state = await bg({cmd: 'state'});
  $('stop').hidden = state.reading === null || state.reading === undefined;
  if (!st || !st.ok) {              // röstmotorn är inte igång än: försök igen en stund, visa sedan felet
    $('status').textContent = 'Röstmotorn startar…';
    if (++tries < 8) poll = setTimeout(refresh, 700); else showErr((st && st.error) || 'Röstmotorn kunde inte startas. Starta om webbläsaren och försök igen.');
    return;
  }
  tries = 0;
  const sel = $('voice'); const cur = sel.value || s.voice || st.voice;
  const sig = JSON.stringify([st.catalog, st.have]);
  if (sig !== shown) {                // bygg bara om listan när något har ändrats (annars stängs den medan man väljer)
    shown = sig; sel.textContent = '';
    for (const v of st.catalog) {
      const o = document.createElement('option'); o.value = v.key;
      o.textContent = voiceLabel(v) + (st.have.includes(v.key) ? '' : ' (hämtas första gången, ' + mb(v.size) + ')');
      sel.appendChild(o);
    }
    for (const k of st.have) if (!st.catalog.some(v => v.key === k)) { const o = document.createElement('option'); o.value = k; o.textContent = 'Hämtad röst'; sel.appendChild(o); }
    if (!sel.options.length) { const o = document.createElement('option'); o.value = ''; o.textContent = 'Inga röster hittades – kontrollera internet'; sel.appendChild(o); }
    sel.disabled = !st.catalog.length && !st.have.length;
    sel.value = [...sel.options].some(o => o.value === cur) ? cur : st.voice;
  }
  const d = st.download;
  if (d && !d.error && d.frac < 1) {
    $('dl').hidden = false; $('dl').querySelector('.bar>div').style.width = Math.round(d.frac * 100) + '%';
    $('dlText').textContent = 'Hämtar rösten… ' + Math.round(d.frac * 100) + ' % (bara första gången)';
    $('status').textContent = 'Rösten förbereds';
    poll = setTimeout(refresh, 500);
  } else {
    $('dl').hidden = true;
    if (d && d.error && !st.have.includes(d.key)) showErr('Rösten kunde inte hämtas (' + d.error + '). Kontrollera internet och försök igen.');
    $('status').textContent = st.have.includes(sel.value) ? 'Redo – fungerar utan internet.' : 'Rösten hämtas automatiskt första gången du läser upp något.';
  }
}
function showErr(msg) { $('err').hidden = !msg; $('err').textContent = msg || ''; }
async function read(mode) {
  showErr('');
  const tab = await activeTab();
  const r = await bg({cmd: 'read', mode, tabId: tab ? tab.id : undefined});
  if (r && r.ok) { window.close(); return; }
  showErr((r && r.error) || 'Det gick inte att läsa upp.');
  if (tab) bg({cmd: 'seen', tabId: tab.id});     // felet visas här: ta bort utropstecknet på knappen
}
$('readSel').onclick = () => read('auto');
$('readPage').onclick = () => read('page');
$('stop').onclick = async () => { await bg({cmd: 'stop'}); refresh(); };
$('voice').onchange = async () => {
  const key = $('voice').value; if (!key) return;
  showErr('');
  await chrome.storage.local.set({voice: key});
  if (st && st.ok && !st.have.includes(key)) await off({cmd: 'download', key});
  refresh();
};
$('rate').oninput = () => { $('rateVal').textContent = fmtRate($('rate').value); };
$('rate').onchange = () => bg({cmd: 'ctl', op: 'rate', value: Number($('rate').value)});   // sparas, och gäller direkt om något läses just nu
$('opts').onclick = () => chrome.runtime.openOptionsPage();
settings().then(s => { $('rate').value = s.rate; $('rateVal').textContent = fmtRate(s.rate); });
// Ett fel som inte kunde visas på sidan (t.ex. kortkommandot på en sida där tillägg inte får köras) visas här
(async () => {
  const [state, tab] = await Promise.all([bg({cmd: 'state'}), activeTab()]);
  if (state.lastError && tab && state.lastError.tabId === tab.id) { showErr(state.lastError.error); bg({cmd: 'seen', tabId: tab.id}); }
})();
refresh();
