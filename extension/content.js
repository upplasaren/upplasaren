// Körs på webbsidan först när du ber om uppläsning. Plockar ut texten, markerar meningen och ordet som läses
// och visar en liten spelare. Texten skickas bara till tilläggets egen röstmotor i webbläsaren.
(() => {
  if (window.__upplasaren) return;
  window.__upplasaren = true;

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
        if (SKIP.has(n.tagName.toUpperCase()) || n.id === 'upplasaren-player') return NodeFilter.FILTER_REJECT;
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
  let host = null, ui = null;
  function player() {
    if (host && host.isConnected) return ui;
    host = document.createElement('div'); host.id = 'upplasaren-player';
    host.style.cssText = 'all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647';
    const sh = host.attachShadow({mode: 'open'});
    sh.innerHTML = `<style>
      :host{all:initial}
      .p{font:15px/1.3 "Segoe UI",system-ui,-apple-system,Arial,sans-serif;color:#1F2937;background:#fff;border:2px solid #2563EB;border-radius:14px;
         box-shadow:0 8px 30px rgba(0,0,0,.22);padding:10px 12px;display:flex;flex-direction:column;gap:8px;min-width:300px;max-width:calc(100vw - 32px)}
      .top{display:flex;align-items:center;gap:8px;justify-content:space-between}
      .name{font-weight:700;color:#2563EB}
      .st{color:#4B5563;font-size:14px}
      .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
      button{font:inherit;font-size:15px;min-height:40px;min-width:40px;padding:6px 10px;border-radius:10px;border:2px solid #CBD5E1;background:#F8FAFC;color:#1F2937;cursor:pointer}
      button:hover{border-color:#2563EB}
      button:focus-visible{outline:3px solid #93C5FD;outline-offset:1px}
      .play{background:#2563EB;border-color:#2563EB;color:#fff;font-weight:600;min-width:110px}
      .rate{min-width:52px;text-align:center;font-variant-numeric:tabular-nums}
      .x{min-height:32px;min-width:32px;padding:2px 8px}
      .bar{height:6px;background:#E5E7EB;border-radius:3px;overflow:hidden}
      .bar>div{height:100%;width:0;background:#2563EB;transition:width .3s}
    </style>
    <div class="p" role="region" aria-label="Uppläsaren">
      <div class="top"><span class="name">Uppläsaren</span><span class="st" aria-live="polite">Startar…</span><button class="x" data-a="stop" aria-label="Stäng">✕</button></div>
      <div class="bar" hidden><div></div></div>
      <div class="row">
        <button data-a="prev" aria-label="Föregående mening">◀ Förra</button>
        <button class="play" data-a="pause">❚❚ Paus</button>
        <button data-a="next" aria-label="Nästa mening">Nästa ▶</button>
        <button data-a="slower" aria-label="Långsammare">−</button><span class="rate">1.00×</span><button data-a="faster" aria-label="Snabbare">+</button>
        <button data-a="stop">■ Stopp</button>
      </div>
    </div>`;
    ui = {st: sh.querySelector('.st'), play: sh.querySelector('.play'), rate: sh.querySelector('.rate'), bar: sh.querySelector('.bar')};
    sh.addEventListener('click', e => { const b = e.target.closest('button'); if (b) action(b.dataset.a); });
    document.documentElement.appendChild(host);
    chrome.storage.local.get('rate').then(s => { state.rate = Number(s.rate) || 1; ui.rate.textContent = state.rate.toFixed(2) + '×'; });
    return ui;
  }
  function toast(msg) {
    const u = player(); u.st.textContent = msg; u.play.disabled = true;
    clearTimeout(toast.t); toast.t = setTimeout(cleanup, 6000);
  }

  // ---------- uppläsning ----------
  const state = {model: null, sents: [], cur: -1, paused: false, rate: 1, t0: 0, pausedAt: 0, pausedFor: 0, dur: 0, words: null, raf: 0};
  const send = m => chrome.runtime.sendMessage({to: 'bg', ...m}).catch(() => ({ok: false}));
  function action(a) {
    if (a === 'stop') { send({cmd: 'ctl', op: 'stop'}); cleanup(); }
    else if (a === 'pause') send({cmd: 'ctl', op: state.paused ? 'resume' : 'pause'});
    else if (a === 'prev' || a === 'next') send({cmd: 'ctl', op: a});
    else if (a === 'slower' || a === 'faster') {
      state.rate = Math.round(Math.min(1.6, Math.max(0.6, state.rate + (a === 'faster' ? 0.1 : -0.1))) * 100) / 100;
      ui.rate.textContent = state.rate.toFixed(2) + '×';
      clearTimeout(action.t); action.t = setTimeout(() => send({cmd: 'ctl', op: 'rate', value: state.rate}), 350);   // vänta tills hon slutat klicka
    }
  }
  function cleanup() {
    cancelAnimationFrame(state.raf);
    if (window.CSS && CSS.highlights) { CSS.highlights.delete('upplasaren-sent'); CSS.highlights.delete('upplasaren-word'); }
    if (host) host.remove(); host = null; ui = null;
    state.model = null; state.sents = []; state.cur = -1; state.paused = false;
  }
  function hl(name, range) {
    if (!(window.CSS && CSS.highlights && window.Highlight)) return;
    if (range) CSS.highlights.set(name, new Highlight(range)); else CSS.highlights.delete(name);
  }
  // Låt sidan rulla med, men inte om hon själv rullar
  let userScrollUntil = 0;
  ['wheel', 'touchmove'].forEach(t => addEventListener(t, () => { userScrollUntil = Date.now() + 4000; }, {passive: true, capture: true}));
  addEventListener('keydown', e => { if (/^(PageUp|PageDown|ArrowUp|ArrowDown|Home|End| )$/.test(e.key)) userScrollUntil = Date.now() + 4000; }, true);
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
      if (Math.abs(r2.top - before) < 2 && (r2.top < 40 || r2.bottom > bottom) && el) el.scrollIntoView({block: 'center', behavior: 'smooth'});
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
    if (wd && state.wordIdx !== k) { state.wordIdx = k; hl('upplasaren-word', rangeFor(state.model, wd.p, wd.end)); }
    if (f < 1) state.raf = requestAnimationFrame(tick);
  }

  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (!m || m.to) return;   // bara meddelanden från bakgrunden (de saknar "to")
    if (m.ev === 'start') {
      clearTimeout(toast.t);
      const model = buildModel(m.mode);
      if (!model) {
        toast(m.mode === 'selection' ? 'Markera texten du vill höra först.' : 'Hittade ingen text att läsa på sidan.');
        reply({ok: false, error: 'Hittade ingen text att läsa.'}); return;
      }
      cleanup();
      state.model = model; state.sents = UplSplit.sentences(model.text);
      const u = player(); u.st.textContent = 'Startar rösten…'; u.play.disabled = false; u.play.textContent = '❚❚ Paus';
      getSelection().removeAllRanges();   // annars syns sidans markering över Uppläsarens
      send({cmd: 'speak', sentences: state.sents.map(s => model.text.slice(s.p, s.end).replace(/\s+/g, ' ').trim()), start: 0});
      reply({ok: true}); return;
    }
    if (!state.model) { reply({ok: true}); return; }
    const u = player();
    if (m.ev === 'prep') { u.bar.hidden = false; u.bar.firstElementChild.style.width = Math.round(m.frac * 100) + '%'; u.st.textContent = 'Hämtar rösten (bara första gången)… ' + Math.round(m.frac * 100) + ' %'; }
    else if (m.ev === 'sent') {
      u.bar.hidden = true;
      state.cur = m.i; state.dur = m.dur; state.t0 = performance.now(); state.pausedFor = 0; state.pausedAt = state.t0; state.paused = !!m.paused; state.wordIdx = -1;
      const s = state.sents[m.i], r = s && rangeFor(state.model, s.p, s.end);
      hl('upplasaren-sent', r); hl('upplasaren-word', null);
      state.words = s ? words(m.i) : null; cancelAnimationFrame(state.raf); state.raf = requestAnimationFrame(tick);
      follow(r);
      u.st.textContent = 'Mening ' + (m.i + 1) + ' av ' + m.n; u.play.textContent = state.paused ? '▶ Fortsätt' : '❚❚ Paus';
    } else if (m.ev === 'paused') { state.paused = true; state.pausedAt = performance.now(); u.play.textContent = '▶ Fortsätt'; }
    else if (m.ev === 'resumed') { if (state.paused) state.pausedFor += performance.now() - state.pausedAt; state.paused = false; u.play.textContent = '❚❚ Paus'; cancelAnimationFrame(state.raf); state.raf = requestAnimationFrame(tick); }
    else if (m.ev === 'error') { u.st.textContent = m.message || 'Något gick fel'; if (m.fatal) { u.play.disabled = true; setTimeout(cleanup, 8000); } }
    else if (m.ev === 'done') cleanup();
    reply({ok: true});
  });
})();
