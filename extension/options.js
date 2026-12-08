let st = null, poll = 0;
function voiceMsg(msg) { $('voiceMsg').hidden = !msg; $('voiceMsg').textContent = msg || ''; }
// Provlyssning: fel (t.ex. att rösten inte kunde startas) visas i stället för att bara bli tyst
async function preview(q) {
  voiceMsg('');
  const r = await off({cmd: 'preview', rate: Number($('rate').value), ...q});
  if (!r || !r.ok) voiceMsg((r && r.error) || 'Det gick inte att provlyssna. Försök igen.');
}
async function renderVoices() {
  st = await off({cmd: 'status'});
  const box = $('voices'); box.innerHTML = '';
  if (!st || !st.ok) { box.innerHTML = '<p class="muted">Röstmotorn startar…</p>'; if (st && st.error) voiceMsg(st.error); clearTimeout(poll); poll = setTimeout(renderVoices, 1500); return; }
  const s = await settings(); const chosen = s.voice || st.voice;
  if (!st.catalog.length) box.innerHTML = '<p class="err">Röstlistan kunde inte hämtas. Kontrollera internet och ladda om sidan.</p>';
  let busy = false;
  for (const v of st.catalog) {
    const row = document.createElement('div'); row.className = 'voice';
    const have = st.have.includes(v.key), d = st.download && st.download.key === v.key ? st.download : null;
    const name = document.createElement('b'); name.textContent = voiceLabel(v); row.appendChild(name);
    const info = document.createElement('span'); info.className = 'muted small';
    const btns = document.createElement('div'); btns.className = 'row';
    if (d && !d.error && d.frac < 1) {
      busy = true; info.textContent = 'Hämtar… ' + Math.round(d.frac * 100) + ' %';
    } else if (have) {
      info.innerHTML = v.key === chosen ? '<span class="ok">✓ Vald röst</span>' : 'Hämtad';
      const t = document.createElement('button'); t.className = 'small'; t.textContent = '▶ Provlyssna'; t.onclick = () => preview({key: v.key});
      btns.appendChild(t);
      if (v.key !== chosen) { const u = document.createElement('button'); u.className = 'small primary'; u.textContent = 'Använd'; u.onclick = async () => { await chrome.storage.local.set({voice: v.key}); renderVoices(); }; btns.appendChild(u); }
      const del = document.createElement('button'); del.className = 'small'; del.textContent = 'Ta bort'; del.onclick = async () => { voiceMsg(''); await off({cmd: 'delete', key: v.key}); renderVoices(); }; btns.appendChild(del);
    } else {
      info.textContent = (d && d.error ? 'Gick inte att hämta (' + d.error + ') · ' : '') + mb(v.size);
      const g = document.createElement('button'); g.className = 'small'; g.textContent = 'Hämta'; g.onclick = async () => { voiceMsg(''); await chrome.storage.local.set({voice: v.key}); await off({cmd: 'download', key: v.key}); renderVoices(); };
      btns.appendChild(g);
    }
    row.append(info, btns); box.appendChild(row);
  }
  if (busy) { clearTimeout(poll); poll = setTimeout(renderVoices, 600); }
}

// ---------- hastighet ----------
$('rate').oninput = () => { $('rateVal').textContent = fmtRate($('rate').value); };
$('rate').onchange = () => bg({cmd: 'ctl', op: 'rate', value: Number($('rate').value)});
$('tryRate').onclick = () => preview({});

// ---------- uttalslista (samma format som Uppläsaren på webben) ----------
const cleanLex = list => (Array.isArray(list) ? list : [])
  .filter(e => e && typeof e.word === 'string' && typeof e.say === 'string')
  .map(e => ({word: e.word.trim().slice(0, 100), say: e.say.trim().slice(0, 200)})).filter(e => e.word && e.say).slice(0, 5000);
let lex = [];
const saveLex = () => chrome.storage.local.set({userLex: lex});
function renderLex() {
  const box = $('lex'); box.innerHTML = '';
  if (!lex.length) { box.innerHTML = '<p class="muted small">Inga egna ord ännu.</p>'; return; }
  lex.forEach((e, i) => {
    const r = document.createElement('div'); r.className = 'lexrow';
    const t = document.createElement('span'); t.textContent = e.word + ' → ' + e.say;
    const p = document.createElement('button'); p.className = 'small'; p.textContent = '▶'; p.setAttribute('aria-label', 'Lyssna på ' + e.word);
    p.onclick = () => preview({text: e.word + '.', userLex: [e]});
    const d = document.createElement('button'); d.className = 'small'; d.textContent = '✕ Ta bort';
    d.onclick = () => { lex.splice(i, 1); saveLex(); renderLex(); };
    r.append(t, p, d); box.appendChild(r);
  });
}
$('lexTry').onclick = () => { const w = $('lexWord').value.trim(), s = $('lexSay').value.trim(); if (w) preview({text: w + '.', userLex: s ? [{word: w, say: s}] : []}); };
$('lexAdd').onclick = () => {
  const w = $('lexWord').value.trim(), s = $('lexSay').value.trim(); if (!w || !s) return;
  lex = lex.filter(e => e.word.toLowerCase() !== w.toLowerCase()); lex.unshift({word: w, say: s}); lex = cleanLex(lex);
  saveLex(); renderLex(); $('lexWord').value = ''; $('lexSay').value = ''; $('lexWord').focus();
};
$('lexSay').addEventListener('keydown', e => { if (e.key === 'Enter') $('lexAdd').click(); });
$('lexImport').onclick = () => $('lexFile').click();
$('lexFile').onchange = async () => {
  const f = $('lexFile').files[0]; if (!f) return;
  try {
    if (f.size > 2e6) throw new Error('för stor');
    const data = JSON.parse(await f.text()); const add = cleanLex(Array.isArray(data) ? data : data.ord);
    const map = new Map(lex.map(e => [e.word.toLowerCase(), e])); let n = 0, u = 0;
    add.forEach(e => { if (map.has(e.word.toLowerCase())) u++; else n++; map.set(e.word.toLowerCase(), e); });
    lex = [...map.values()].slice(0, 5000); saveLex(); renderLex();
    $('lexMsg').textContent = 'Importerad: ' + n + ' nya ord, ' + u + ' uppdaterade.';
  } catch (e) { $('lexMsg').textContent = 'Filen kunde inte läsas (är det en uttalslista från Uppläsaren?).'; }
  $('lexFile').value = '';
};
$('lexExport').onclick = () => {
  const blob = new Blob([JSON.stringify({app: 'Uppläsaren', typ: 'uttalslista', version: 1, ord: lex}, null, 1)], {type: 'application/json'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'uttalslista.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('keys').onclick = () => chrome.tabs.create({url: 'chrome://extensions/shortcuts'});

(async () => {
  const s = await settings();
  $('rate').value = s.rate; $('rateVal').textContent = fmtRate(s.rate);
  lex = cleanLex(s.userLex); renderLex();
  if (new URLSearchParams(location.search).has('valkommen')) {
    $('welcome').hidden = false;
    const st0 = await off({cmd: 'status'});
    if (st0 && st0.ok && !st0.have.includes(st0.voice)) await off({cmd: 'download', key: st0.voice});
  }
  renderVoices();
})();
