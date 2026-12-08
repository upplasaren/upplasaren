let st = null, poll = 0;
async function refresh() {
  st = await off({cmd: 'status'});
  const s = await settings();
  const reading = (await bg({cmd: 'state'})).reading;
  $('stop').hidden = reading === null || reading === undefined;
  if (!st || !st.ok) { $('status').textContent = 'Röstmotorn startar…'; return; }
  const sel = $('voice'); const cur = sel.value || s.voice || st.voice;
  sel.innerHTML = '';
  for (const v of st.catalog) {
    const o = document.createElement('option'); o.value = v.key;
    o.textContent = voiceLabel(v) + (st.have.includes(v.key) ? '' : ' (hämtas första gången, ' + mb(v.size) + ')');
    sel.appendChild(o);
  }
  if (!st.catalog.length) { const o = document.createElement('option'); o.textContent = 'Inga röster hittades – kontrollera internet'; sel.appendChild(o); }
  sel.value = st.catalog.some(v => v.key === cur) ? cur : st.voice;
  const d = st.download;
  if (d && !d.error && d.frac < 1) {
    $('dl').hidden = false; $('dl').querySelector('.bar>div').style.width = Math.round(d.frac * 100) + '%';
    $('dlText').textContent = 'Hämtar rösten… ' + Math.round(d.frac * 100) + ' % (bara första gången)';
    $('status').textContent = 'Rösten förbereds';
    clearTimeout(poll); poll = setTimeout(refresh, 500);
  } else {
    $('dl').hidden = true;
    if (d && d.error) showErr('Rösten kunde inte hämtas (' + d.error + '). Kontrollera internet och försök igen.');
    $('status').textContent = st.have.includes(sel.value) ? 'Redo – fungerar utan internet.' : 'Rösten hämtas automatiskt första gången du läser upp något.';
  }
}
function showErr(msg) { $('err').hidden = !msg; $('err').textContent = msg || ''; }
async function read(mode) {
  showErr('');
  const r = await bg({cmd: 'read', mode});
  if (r && r.ok) window.close(); else showErr((r && r.error) || 'Det gick inte att läsa upp.');
}
$('readSel').onclick = () => read('auto');
$('readPage').onclick = () => read('page');
$('stop').onclick = async () => { await bg({cmd: 'stop'}); refresh(); };
$('voice').onchange = async () => {
  await chrome.storage.local.set({voice: $('voice').value});
  if (st && !st.have.includes($('voice').value)) { await off({cmd: 'download', key: $('voice').value}); }
  refresh();
};
$('rate').oninput = () => { $('rateVal').textContent = Number($('rate').value).toFixed(2) + '×'; };
$('rate').onchange = async () => {
  const v = Number($('rate').value); await chrome.storage.local.set({rate: v});
  if ((await bg({cmd: 'state'})).reading !== null) bg({cmd: 'ctl', op: 'rate', value: v});
};
$('opts').onclick = () => chrome.runtime.openOptionsPage();
settings().then(s => { $('rate').value = s.rate; $('rateVal').textContent = Number(s.rate).toFixed(2) + '×'; });
refresh();
