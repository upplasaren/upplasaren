/* Uppläsaren för webbplatser: Lyssna-knappen. Läggs in med
   <script src="https://upplasaren.se/webb/lyssna.js" data-site="KUND" defer></script>
   Knappen sätter inga kakor och skickar inget om besökaren. Den hämtar bara ljud och ordtider från upplasaren.se. */
(function () {
  if (window.__upplasaren) return; window.__upplasaren = true;
  var me = document.currentScript || document.querySelector('script[data-site][src*="lyssna.js"]');
  var SITE = (me && me.getAttribute('data-site')) || window.UPPLASAREN_SITE;
  var BASE = (me && me.src ? me.src : 'https://upplasaren.se/webb/lyssna.js').replace(/lyssna\.js.*$/, '') + 's/' + SITE + '/';
  if (!SITE) return;
  var X = UpplasarenExtract;

  function start() {
    fetch(BASE + 'index.json', {credentials: 'omit'}).then(function (r) { return r.json(); }).then(function (idx) {
      var page = idx.pages[decodeURI(location.pathname)];
      if (!page) return;
      var root = X.findRoot(idx.config || {});
      if (!root) return;
      var ex = X.extract(root);
      if (ex.hash !== page.hash) { console.info('Uppläsaren: sidan har ändrats sedan ljudet gjordes', ex.hash, page.hash); return; }
      build(root, ex, page);
    }).catch(function (e) { console.info('Uppläsaren:', e); });
  }

  function build(root, ex, page) {
    var words = X.words(ex.text), times = null, cur = -1, raf = 0, userScroll = 0;
    var hl = window.Highlight && window.CSS && CSS.highlights ? new Highlight() : null;
    if (hl) {
      CSS.highlights.set('upplasaren-ord', hl);
      var st = document.createElement('style'); st.setAttribute('data-upplasaren', '');
      st.textContent = '::highlight(upplasaren-ord){background-color:#FDE047;color:#111827}';
      document.head.appendChild(st);
    }
    var host = document.createElement('div'); host.setAttribute('data-upplasaren', '');
    host.style.cssText = 'display:block;margin:0 0 14px 0';
    var sh = host.attachShadow({mode: 'closed'});
    sh.innerHTML = '<style>' +
      ':host{all:initial}.bar{display:inline-flex;align-items:center;gap:10px;flex-wrap:wrap;font:600 15px/1.2 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:#1F2937;background:#EFF6FF;border:2px solid #BFD3FE;border-radius:12px;padding:6px 10px}' +
      'button{font:inherit;border:0;border-radius:9px;cursor:pointer;padding:8px 14px;background:#1D4ED8;color:#fff}' +
      'button.x{background:transparent;color:#1F2937;padding:8px 10px}button:focus-visible{outline:3px solid #1E3A8A;outline-offset:2px}' +
      '.p{width:140px;height:6px;background:#DBEAFE;border-radius:3px;overflow:hidden}.p i{display:block;height:100%;width:0;background:#1D4ED8}' +
      '.t{font-weight:500;font-variant-numeric:tabular-nums;font-size:13px;color:#374151}.on .p,.on .t,.on .x{display:block}.p,.t,.x{display:none}' +
      '.by{font-weight:500;font-size:12px;color:#4B5563}</style>' +
      '<div class="bar" role="region" aria-label="Lyssna på sidan"><button class="go" type="button">▶ Lyssna</button>' +
      '<div class="p" aria-hidden="true"><i></i></div><span class="t"></span><button class="x" type="button" aria-label="Stoppa uppläsningen">✕</button>' +
      '<span class="by">Uppläsaren</span></div>';
    var bar = sh.querySelector('.bar'), go = sh.querySelector('.go'), x = sh.querySelector('.x'), prog = sh.querySelector('.p i'), tm = sh.querySelector('.t');
    var h1 = root.querySelector('h1');
    (h1 && h1.parentNode ? h1.parentNode : root).insertBefore(host, h1 && h1.parentNode ? h1.nextSibling : root.firstChild);

    var a = new Audio(); a.preload = 'none';
    function fmt(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
    function label() { go.textContent = a.paused ? (a.currentTime > 0 && !a.ended ? '▶ Fortsätt' : '▶ Lyssna') : '❚❚ Paus'; }
    function at(s) { var lo = 0, hi = times.length - 1, k = -1; while (lo <= hi) { var m = (lo + hi) >> 1; if (times[m] <= s + 0.05) { k = m; lo = m + 1; } else hi = m - 1; } return k; }
    function mark(i) {
      if (i === cur) return; cur = i;
      if (!hl) return; hl.clear(); if (i < 0) return;
      var r = X.range(ex, words[i][0], words[i][1]); if (!r) return;
      hl.add(r);
      if (Date.now() - userScroll > 4000) {
        var b = r.getBoundingClientRect();
        if (b.top < 70 || b.bottom > innerHeight - 70) scrollTo({top: scrollY + b.top - innerHeight / 3, behavior: 'smooth'});
      }
    }
    function tick() {
      if (times) mark(at(a.currentTime));
      prog.style.width = (100 * a.currentTime / page.duration) + '%';
      tm.textContent = fmt(a.currentTime) + ' / ' + fmt(page.duration);
      if (!a.paused) raf = requestAnimationFrame(tick);
    }
    addEventListener('wheel', function () { userScroll = Date.now(); }, {passive: true});
    addEventListener('touchmove', function () { userScroll = Date.now(); }, {passive: true});
    a.addEventListener('play', function () { bar.classList.add('on'); label(); cancelAnimationFrame(raf); tick(); });
    a.addEventListener('pause', function () { label(); tick(); });
    a.addEventListener('ended', function () { label(); mark(-1); });
    go.addEventListener('click', function () {
      if (!a.src) {
        go.textContent = 'Laddar…';
        fetch(BASE + page.id + '.json', {credentials: 'omit'}).then(function (r) { return r.json(); }).then(function (d) {
          times = d.t; a.src = BASE + page.id + '.mp3'; a.play();
        });
        return;
      }
      if (a.paused) { if (a.ended) a.currentTime = 0; a.play(); } else a.pause();
    });
    x.addEventListener('click', function () { a.pause(); a.currentTime = 0; mark(-1); bar.classList.remove('on'); label(); });
    root.addEventListener('click', function (e) {                      // tryck på ett ord under uppläsningen: hoppa dit
      if (!times || a.paused || e.target.closest('a,button,input,select,textarea')) return;
      var p = document.caretPositionFromPoint ? document.caretPositionFromPoint(e.clientX, e.clientY) : null;
      var node = p ? p.offsetNode : null, off = p ? p.offset : 0;
      if (!p && document.caretRangeFromPoint) { var cr = document.caretRangeFromPoint(e.clientX, e.clientY); if (cr) { node = cr.startContainer; off = cr.startOffset; } }
      if (!node) return;
      for (var i = 0; i < ex.segs.length; i++) {
        var s = ex.segs[i];
        if (s.node === node && off >= s.from && off <= s.to) {
          var pos = s.at + (off - s.from);
          for (var w = 0; w < words.length; w++) if (words[w][1] >= pos) { a.currentTime = times[w]; return; }
        }
      }
    });
    label();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
