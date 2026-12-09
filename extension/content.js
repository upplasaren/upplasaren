// Körs på webbsidan först när du ber om uppläsning. Plockar ut texten, markerar meningen och ordet som läses
// och visar en liten spelare. Texten skickas bara till tilläggets egen röstmotor i webbläsaren.
// Webbsidans egna skript kommer inte åt något här: skriptet körs i tilläggets egen värld och spelaren ligger i en stängd skuggrot.
(() => {
  // En äldre kopia (t.ex. efter att tillägget uppdaterats) städas bort och ersätts.
  // (typeof-kontrollen: ett element på sidan med id="__upplasaren" syns annars som window.__upplasaren)
  const old = window.__upplasaren;
  if (old && typeof old.dispose === 'function') { try { old.dispose(); } catch (e) {} }
  // en spelare som blivit kvar från en kopia som inte längre går att nå (tillägget har laddats om) tas också bort
  try { document.querySelectorAll('#upplasaren-player').forEach(e => e.remove()); if (window.CSS && CSS.highlights) { CSS.highlights.delete('upplasaren-sent'); CSS.highlights.delete('upplasaren-word'); } } catch (e) {}
  const Split = globalThis.UplSplit;
  const life = new AbortController();

  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'VIDEO', 'AUDIO', 'IFRAME', 'OBJECT', 'SELECT', 'OPTION', 'TEXTAREA', 'INPUT', 'MATH', 'HEAD']);
  const SKIP_PAGE = new Set(['NAV', 'HEADER', 'FOOTER', 'ASIDE', 'FORM', 'BUTTON', 'DIALOG', 'FIGCAPTION']);
  const SKIP_ROLE = /^(navigation|banner|contentinfo|complementary|search|menu|menubar|toolbar|dialog|alert)$/;
  const SKIP_NAME = /(^|[\s_-])(cookie|consent|share|sharing|social|advert|ads?|newsletter|breadcrumbs?|related|comments?|sidebar|skip-?link|sr-only|visually-?hidden)([\s_-]|$)/i;
  const INLINE = new Set(['inline', 'inline-block', 'inline-flex', 'inline-grid', 'contents', 'ruby', 'ruby-text']);

  // ---------- plocka ut text ----------
  const blockCache = new WeakMap();
  function blockOf(node) {
    let el = node.nodeType === 1 ? node : node.parentElement;
    while (el && el !== document.body) {
      let b = blockCache.get(el);
      if (b === undefined) { b = !INLINE.has(getComputedStyle(el).display); blockCache.set(el, b); }
      if (b) return el;
      el = el.parentElement;
    }
    return document.body;
  }
  function visible(el) {
    if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
    // display: contents har ingen egen ruta, så checkVisibility säger alltid nej. ChatGPT lägger fetstil i sådana element.
    // Barnen kontrolleras ändå var för sig, så här räcker det att elementet inte är dolt.
    const cs = getComputedStyle(el);
    if (cs.display === 'contents') return cs.visibility !== 'hidden' && cs.visibility !== 'collapse';
    return el.checkVisibility ? el.checkVisibility({visibilityProperty: true, contentVisibilityAuto: false}) : true;
  }
  // Går igenom texten under root och bygger en lång sträng + en karta tillbaka till sidans textnoder
  function collect(root, pageMode, range) {
    let text = ''; const segs = []; let lastBlock = null, brk = false;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === 3) return (!range || range.intersectsNode(n)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        if (range && !range.intersectsNode(n)) return NodeFilter.FILTER_REJECT;
        if (n.tagName === 'BR') return NodeFilter.FILTER_ACCEPT;
        if (SKIP.has(n.tagName.toUpperCase()) || n === host) return NodeFilter.FILTER_REJECT;
        if (pageMode && n !== root) {
          if (SKIP_PAGE.has(n.tagName) || SKIP_ROLE.test(n.getAttribute('role') || '')) return NodeFilter.FILTER_REJECT;
          if (SKIP_NAME.test((n.id || '') + ' ' + (typeof n.className === 'string' ? n.className : ''))) return NodeFilter.FILTER_REJECT;
        }
        if (!visible(n)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_SKIP;   // elementet själv ger ingen text, men barnen gås igenom
      },
    });
    let n;
    while ((n = w.nextNode())) {
      if (n.nodeType !== 3) { brk = true; continue; }
      let from = 0, to = n.data.length;
      if (range) { if (n === range.startContainer) from = range.startOffset; if (n === range.endContainer) to = range.endOffset; }
      if (to <= from || !/\S/.test(n.data.slice(from, to))) {
        if (n.data.includes('\n') && n.parentElement && /^(pre|pre-wrap|pre-line)$/.test(getComputedStyle(n.parentElement).whiteSpace)) brk = true;
        continue;
      }
      const b = blockOf(n);
      if (text && (brk || (lastBlock !== null && b !== lastBlock))) text += '\n';   // nytt stycke, rubrik, listpunkt eller <br>
      lastBlock = b; brk = false;
      // radbrytningar i källkoden är inga meningsslut: gör alla blanktecken till mellanslag (samma längd)
      segs.push({node: n, off: from, start: text.length, len: to - from});
      text += n.data.slice(from, to).replace(/\s/g, ' ');
    }
    return {text, segs};
  }
  function locate(segs, pos, isEnd) {
    let lo = 0, hi = segs.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1, s = segs[mid];
      if (isEnd ? pos <= s.start : pos < s.start) hi = mid - 1;
      else if (isEnd ? pos > s.start + s.len : pos >= s.start + s.len) lo = mid + 1;
      else return {node: s.node, offset: s.off + pos - s.start};
    }
    const s = segs[Math.max(0, Math.min(segs.length - 1, lo))];
    return {node: s.node, offset: isEnd ? s.off + s.len : s.off};
  }
  function rangeFor(model, p, end) {
    if (!model.segs) return null;
    try {
      const a = locate(model.segs, p, false), b = locate(model.segs, end, true);
      const r = document.createRange(); r.setStart(a.node, a.offset); r.setEnd(b.node, b.offset); return r;
    } catch (e) { return null; }
  }
  // Huvudtexten på sidan: artikeln, eller det element som har mest brödtext
  function findMain() {
    const score = el => { let s = 0; el.querySelectorAll('p, li, h1, h2, h3, blockquote, td').forEach(p => { s += p.textContent.trim().length; }); return s; };
    const cands = new Set(document.querySelectorAll('article, main, [role=main], #content, #main, .content, .post, .entry-content, .article-body, .article__body'));
    const byParent = new Map();
    document.querySelectorAll('p').forEach(p => { const par = p.parentElement; if (par) byParent.set(par, (byParent.get(par) || 0) + p.textContent.trim().length); });
    [...byParent.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([el]) => cands.add(el.closest('article, main, section') || el));
    const scored = [...cands].filter(visible).map(el => ({el, s: score(el)})).sort((a, b) => b.s - a.s);
    if (!scored.length || scored[0].s < 200) return document.body;
    // en mindre del inuti vinnaren med nästan all text (utan sidospalter och menyer) är bättre
    let best = scored[0];
    for (const c of scored) if (c.el !== best.el && best.el.contains(c.el) && c.s >= best.s * 0.85) best = c;
    return best.el;
  }

  function buildModel(mode) {
    const ae = document.activeElement;
    // markerat i en textruta (t.ex. när man skriver): läs bara texten, utan markering på sidan
    if (mode !== 'page' && ae && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && /^(text|search|)$/.test(ae.type))) && ae.selectionEnd > ae.selectionStart) {
      return {text: ae.value.slice(ae.selectionStart, ae.selectionEnd), segs: null};
    }
    // markerat i en inbäddad ram på samma webbplats: läs texten utan markering (andra webbplatsers ramar går inte att nå härifrån)
    if (mode !== 'page' && ae && ae.tagName === 'IFRAME') {
      try { const fs = ae.contentWindow.getSelection(), t = fs && !fs.isCollapsed ? fs.toString() : ''; if (/[\p{L}\p{N}]/u.test(t)) return {text: t, segs: null}; } catch (e) {}
    }
    const sel = getSelection();
    if (mode !== 'page' && sel && sel.rangeCount && !sel.isCollapsed && /\S/.test(sel.toString())) {
      let text = '', segs = [];
      for (let i = 0; i < sel.rangeCount; i++) {
        const r = sel.getRangeAt(i); if (r.collapsed) continue;
        const root = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
        const m = collect(root, false, r);
        if (text && m.text) text += '\n';
        const base = text.length; m.segs.forEach(s => { s.start += base; segs.push(s); }); text += m.text;
      }
      if (/[\p{L}\p{N}]/u.test(text)) return {text, segs, selection: true};
    }
    if (mode === 'selection') return null;
    const m = collect(findMain(), true, null);
    return /[\p{L}\p{N}]/u.test(m.text) ? m : null;
  }

  // ---------- spelaren ----------
  const CSS_TEXT = `
    .p{font:15px/1.3 "Segoe UI",system-ui,-apple-system,Arial,sans-serif;color:#1F2937;background:#fff;border:2px solid #2563EB;border-radius:14px;
       box-shadow:0 8px 30px rgba(0,0,0,.22);padding:10px 12px;display:flex;flex-direction:column;gap:8px;box-sizing:border-box;
       min-width:min(300px,calc(100vw - 32px));max-width:calc(100vw - 32px);direction:ltr;text-align:left}
    [hidden]{display:none !important}
    .top{display:flex;align-items:center;gap:8px;justify-content:space-between}
    .name{font-weight:700;color:#2563EB}
    .st{color:#4B5563;font-size:14px;flex:1;min-width:0;overflow-wrap:anywhere}
    .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
    button{font:inherit;font-size:15px;min-height:40px;min-width:40px;padding:6px 10px;border-radius:10px;border:2px solid #CBD5E1;background:#F8FAFC;color:#1F2937;cursor:pointer;margin:0}
    button:hover{border-color:#2563EB}
    button:focus-visible{outline:3px solid #93C5FD;outline-offset:1px}
    .play{background:#2563EB;border-color:#2563EB;color:#fff;font-weight:600;min-width:110px}
    .rate{min-width:52px;text-align:center;font-variant-numeric:tabular-nums}
    .x{min-height:32px;min-width:32px;padding:2px 8px}
    .bar{height:6px;background:#E5E7EB;border-radius:3px;overflow:hidden}
    .bar>div{height:100%;width:0;background:#2563EB;transition:width .3s}`;
  // Sidans egna stilar ska inte kunna flytta, dölja eller förvränga spelaren (även på sidor som skrivs från höger till vänster)
  const HOST_STYLE = {all: 'initial', position: 'fixed', right: '16px', bottom: '16px', 'z-index': '2147483647', display: 'block', direction: 'ltr', 'unicode-bidi': 'isolate'};
  const el = (tag, props, kids) => {
    const e = document.createElement(tag);
    for (const k in props || {}) { if (k === 'text') e.textContent = props[k]; else if (k === 'cls') e.className = props[k]; else e.setAttribute(k, props[k]); }
    (kids || []).forEach(c => e.appendChild(c));
    return e;
  };
  let host = null, ui = null;
  function player() {
    if (host && host.isConnected) return ui;
    if (host) host.remove();
    host = document.createElement('div'); host.id = 'upplasaren-player'; host.setAttribute('dir', 'ltr'); host.setAttribute('lang', 'sv'); host.setAttribute('translate', 'no');
    for (const k in HOST_STYLE) host.style.setProperty(k, HOST_STYLE[k], 'important');
    // Stängd skuggrot: sidans skript kan varken läsa spelaren eller trycka på dess knappar. Inget innerHTML och ingen <style>,
    // så det fungerar också på sidor med sträng CSP eller Trusted Types.
    const sh = host.attachShadow({mode: 'closed'});
    try { const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS_TEXT); sh.adoptedStyleSheets = [sheet]; }
    catch (e) { const st0 = document.createElement('style'); st0.textContent = CSS_TEXT; sh.appendChild(st0); }   // äldre Chrome
    const btn = (a, text, label, cls) => el('button', Object.assign({type: 'button', 'data-a': a, text}, label ? {'aria-label': label} : {}, cls ? {cls} : {}));
    const st = el('span', {cls: 'st', 'aria-live': 'polite', text: 'Startar…'});
    const bar = el('div', {cls: 'bar', hidden: ''}, [el('div')]);
    const play = btn('pause', '❚❚ Paus', null, 'play');
    const rate = el('span', {cls: 'rate', text: fmtRate(state.rate)});
    const row = el('div', {cls: 'row'}, [btn('prev', '◀ Förra', 'Föregående mening'), play, btn('next', 'Nästa ▶', 'Nästa mening'),
      btn('slower', '−', 'Långsammare'), rate, btn('faster', '+', 'Snabbare'), btn('stop', '■ Stopp')]);
    sh.appendChild(el('div', {cls: 'p', role: 'region', 'aria-label': 'Uppläsaren'}, [
      el('div', {cls: 'top'}, [el('span', {cls: 'name', text: 'Uppläsaren'}), st, btn('stop', '✕', 'Stäng', 'x')]), bar, row]));
    ui = {st, play, rate, bar, row};
    // bara riktiga klick från användaren räknas, inte sådana som ett skript på sidan hittat på
    sh.addEventListener('click', e => { if (!e.isTrusted) return; const b = e.target.closest && e.target.closest('button'); if (b) action(b.dataset.a); });
    document.documentElement.appendChild(host);
    return ui;
  }
  const fmtRate = r => r.toFixed(2).replace('.', ',') + '×';
  // Ett meddelande utan uppläsning (t.ex. "Markera texten först"): bara texten och stängknappen, försvinner av sig självt
  function message(msg, ms) {
    const u = player(); u.st.textContent = msg; u.row.hidden = true; u.bar.hidden = true;
    clearTimeout(state.closeT); state.closeT = setTimeout(cleanup, ms || 7000);
  }
  function fatal(msg) {
    cancelAnimationFrame(state.raf); clearTimeout(state.watchT); hl('upplasaren-word', null); hl('upplasaren-sent', null);
    state.model = null; state.out = null; state.sents = [];
    message(msg, 10000);
  }

  // ---------- uppläsning ----------
  const state = {model: null, sents: [], out: null, cur: -1, paused: false, rate: 1, t0: 0, pausedAt: 0, pausedFor: 0, dur: 0, words: null, raf: 0, wordIdx: -1, started: 0, closeT: 0, watchT: 0, rateT: 0, flashT: 0};
  const alive = () => { try { return !!chrome.runtime.id; } catch (e) { return false; } };
  // Till bakgrunden. Om tillägget har uppdaterats eller stängts av medan sidan var öppen går det inte längre: städa då bort spelaren.
  async function send(m) {
    try { return (await chrome.runtime.sendMessage({to: 'bg', ...m})) || {ok: false}; }
    catch (e) { if (!alive()) dispose(); return {ok: false, dead: true}; }
  }
  const status = (i, n) => 'Mening ' + (i + 1) + ' av ' + n;
  // Svaret på ett kommando: om röstmotorn har startats om (och glömt texten) skickas texten dit igen och läsningen fortsätter
  function settle(r, op) {
    if (!state.model || !r || r.ok || r.dead) return;
    if (r.lost) {
      if (!state.out) { fatal('Uppläsningen avbröts. Starta den igen.'); return; }
      let start = Math.max(0, state.cur) + (op === 'next' ? 1 : op === 'prev' ? -1 : 0);
      start = Math.max(0, Math.min(state.out.length - 1, start));
      const paused = op === 'pause' ? true : op === 'resume' ? false : (op === 'rate' || op === 'ping') ? state.paused : false;
      const model = state.model;
      send({cmd: 'speak', sentences: state.out, start, paused}).then(r2 => { if (!r2.ok && !r2.dead && state.model === model) fatal(r2.error || 'Röstmotorn kunde inte startas. Försök igen.'); });
    } else if (r.gone && Date.now() - state.started > 3000) cleanup();     // bakgrunden läser inte längre här
    else if (r.error) fatal(r.error);
  }
  // Vakthund: om inget hörs av från röstmotorn långt efter att meningen borde vara slut, fråga om den lever
  function watch(ms) {
    clearTimeout(state.watchT);
    state.watchT = setTimeout(async () => {
      if (!state.model || state.paused) return;
      const r = await send({cmd: 'ctl', op: 'ping'});
      if (r.ok) watch(15000); else settle(r, 'ping');
    }, ms);
  }
  async function action(a) {
    if (a === 'stop') { cleanup(); send({cmd: 'ctl', op: 'stop'}); return; }
    if (!state.model) return;
    if (a === 'pause') { const op = state.paused ? 'resume' : 'pause'; settle(await send({cmd: 'ctl', op}), op); }
    else if (a === 'prev' || a === 'next') settle(await send({cmd: 'ctl', op: a}), a);
    else if (a === 'slower' || a === 'faster') {
      state.rate = Math.round(Math.min(1.6, Math.max(0.6, state.rate + (a === 'faster' ? 0.1 : -0.1))) * 100) / 100;
      if (ui) ui.rate.textContent = fmtRate(state.rate);
      clearTimeout(state.rateT); state.rateT = setTimeout(async () => settle(await send({cmd: 'ctl', op: 'rate', value: state.rate}), 'rate'), 350);   // vänta tills hon slutat klicka
    }
  }
  function cleanup() {
    cancelAnimationFrame(state.raf);
    ['closeT', 'watchT', 'rateT', 'flashT'].forEach(k => clearTimeout(state[k]));
    hl('upplasaren-sent', null); hl('upplasaren-word', null);
    if (host) host.remove(); host = null; ui = null;
    state.model = null; state.sents = []; state.out = null; state.cur = -1; state.paused = false; state.words = null;
  }
  function hl(name, range, priority) {
    try {
      if (!(window.CSS && CSS.highlights && window.Highlight)) return;
      if (range) { const h = new Highlight(range); h.priority = priority || 0; CSS.highlights.set(name, h); } else CSS.highlights.delete(name);
    } catch (e) {}
  }
  // Låt sidan rulla med, men inte om hon själv rullar
  let userScrollUntil = 0;
  ['wheel', 'touchmove'].forEach(t => addEventListener(t, () => { userScrollUntil = Date.now() + 4000; }, {passive: true, capture: true, signal: life.signal}));
  addEventListener('keydown', e => { if (/^(PageUp|PageDown|ArrowUp|ArrowDown|Home|End| )$/.test(e.key)) userScrollUntil = Date.now() + 4000; }, {capture: true, signal: life.signal});
  function follow(range) {
    if (!range || Date.now() < userScrollUntil) return;
    const r = range.getBoundingClientRect(); if (!r.width && !r.height) return;
    const bottom = innerHeight - (host ? host.getBoundingClientRect().height + 30 : 0);
    if (r.top >= 40 && r.bottom <= bottom) return;
    const el = range.startContainer.parentElement;
    const before = r.top;
    window.scrollBy({top: r.top - innerHeight * 0.3, behavior: 'smooth'});
    setTimeout(() => {   // texten ligger i en egen rullruta: rulla den i stället
      const r2 = range.getBoundingClientRect();
      if (Math.abs(r2.top - before) < 2 && (r2.top < 40 || r2.bottom > bottom) && el && el.isConnected) el.scrollIntoView({block: 'center', behavior: 'smooth'});
    }, 450);
  }
  function words(i) {
    const s = state.sents[i], t = state.model.text.slice(s.p, s.end), out = []; const re = /\S+/g; let m, total = 0;
    while ((m = re.exec(t))) { const wgt = m[0].length + 2 + (/[,.;:!?]$/.test(m[0]) ? 4 : 0); out.push({p: s.p + m.index, end: s.p + m.index + m[0].length, w: wgt}); total += wgt; }
    let acc = 0; out.forEach(o => { o.from = acc / total; acc += o.w; });
    return out;
  }
  function tick() {
    if (!state.words || !state.model) return;
    const now = performance.now();
    const el = ((state.paused ? state.pausedAt : now) - state.t0 - state.pausedFor) / 1000;
    const f = state.dur ? Math.min(1, el / state.dur) : 0;
    let k = 0; while (k + 1 < state.words.length && state.words[k + 1].from <= f) k++;
    const wd = state.words[k];
    if (wd && state.wordIdx !== k) { state.wordIdx = k; hl('upplasaren-word', rangeFor(state.model, wd.p, wd.end), 1); }
    if (f < 1 && !state.paused) state.raf = requestAnimationFrame(tick);
  }
  function begin(model, rate) {
    cleanup();
    state.model = model; state.started = Date.now(); state.rate = Math.min(1.6, Math.max(0.6, Number(rate) || 1));
    const u = player(); u.st.textContent = 'Startar rösten…'; u.row.hidden = false; u.play.textContent = '❚❚ Paus';
  }

  function onMessage(m, sender, reply) {
    if (!m || m.to || typeof m.ev !== 'string') return;
    if (!sender || sender.id !== chrome.runtime.id || sender.tab) return;   // bara från tilläggets bakgrund, aldrig från en annan flik
    if (m.ev === 'ping') { reply({ok: true}); return; }
    if (m.ev === 'start') {
      let model = null;
      try { model = buildModel(m.mode); } catch (e) {}
      if (!model) {
        const msg = m.mode === 'selection' ? 'Markera texten du vill höra först.' : 'Hittade ingen text att läsa på sidan.';
        if (!m.quiet) {
          if (state.model && ui) {      // något läses redan: visa meddelandet en stund och fortsätt läsa
            const u = ui, back = state.cur >= 0 ? status(state.cur, state.out ? state.out.length : state.n || 0) : '';
            u.st.textContent = msg; clearTimeout(state.flashT); state.flashT = setTimeout(() => { if (ui === u && u.st.textContent === msg) u.st.textContent = back; }, 4000);
          } else message(msg);
        }
        reply({ok: false, error: 'Hittade ingen text att läsa.'}); return;
      }
      begin(model, m.rate);
      state.sents = Split.sentences(model.text);
      state.out = state.sents.map(s => model.text.slice(s.p, s.end).replace(/\s+/g, ' ').trim());
      try { getSelection().removeAllRanges(); } catch (e) {}   // annars syns sidans markering över Uppläsarens
      send({cmd: 'speak', sentences: state.out, start: 0}).then(r => { if (!r.ok && !r.dead && state.model === model) fatal(r.error || 'Röstmotorn kunde inte startas. Försök igen.'); });
      reply({ok: true}); return;
    }
    if (m.ev === 'plain') {             // bakgrunden läser en text som sidan inte kommer åt: visa bara spelaren
      begin({text: '', segs: null}, m.rate); reply({ok: true}); return;
    }
    if (m.ev === 'error' && m.fatal) { fatal(m.message || 'Något gick fel. Försök igen.'); reply({ok: true}); return; }
    if (!state.model) { reply({ok: true}); return; }
    const u = player();
    if (m.ev === 'prep') { const pc = Math.round(Math.min(1, Math.max(0, Number(m.frac) || 0)) * 100); u.bar.hidden = false; u.bar.firstElementChild.style.width = pc + '%'; u.st.textContent = 'Hämtar rösten (bara första gången)… ' + pc + ' %'; }
    else if (m.ev === 'sent') {
      u.bar.hidden = true;
      state.cur = m.i; state.n = m.n; state.dur = m.dur; state.t0 = performance.now(); state.pausedFor = 0; state.pausedAt = state.t0; state.paused = !!m.paused; state.wordIdx = -1;
      const s = state.sents[m.i], r = s && rangeFor(state.model, s.p, s.end);
      hl('upplasaren-sent', r); hl('upplasaren-word', null);
      state.words = s && state.model.segs ? words(m.i) : null; cancelAnimationFrame(state.raf); state.raf = requestAnimationFrame(tick);
      follow(r);
      u.st.textContent = status(m.i, m.n); u.play.textContent = state.paused ? '▶ Fortsätt' : '❚❚ Paus';
      if (!state.paused) watch((Number(m.dur) || 0) * 1000 + 12000);
    } else if (m.ev === 'pos') { state.cur = m.i; cancelAnimationFrame(state.raf); hl('upplasaren-word', null); u.st.textContent = status(m.i, m.n); watch(15000); }
    else if (m.ev === 'rate') { state.rate = Math.min(1.6, Math.max(0.6, Number(m.value) || 1)); u.rate.textContent = fmtRate(state.rate); }
    else if (m.ev === 'paused') { state.paused = true; state.pausedAt = performance.now(); u.play.textContent = '▶ Fortsätt'; clearTimeout(state.watchT); }
    else if (m.ev === 'resumed') { if (state.paused) state.pausedFor += performance.now() - state.pausedAt; state.paused = false; u.play.textContent = '❚❚ Paus'; cancelAnimationFrame(state.raf); state.raf = requestAnimationFrame(tick); watch((Number(state.dur) || 0) * 1000 + 12000); }
    else if (m.ev === 'error') { u.st.textContent = m.message || 'Något gick fel'; }
    else if (m.ev === 'done') cleanup();
    reply({ok: true});
  }
  chrome.runtime.onMessage.addListener(onMessage);
  function dispose() {
    cleanup(); life.abort();
    try { chrome.runtime.onMessage.removeListener(onMessage); } catch (e) {}
    if (window.__upplasaren === me) { try { delete window.__upplasaren; } catch (e) {} }
  }
  const me = {dispose};
  window.__upplasaren = me;
})();
