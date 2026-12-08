/* Uppläsaren för webbplatser: läser ut texten som ska läsas upp ur en sida.
   Samma kod körs när ljudet görs och i knappen på kundens sida, så orden i ljudet
   och orden på sidan matchar ett till ett. Ändras den här filen måste ljudet göras om. */
var UpplasarenExtract = (function () {
  var SKIP = /^(SCRIPT|STYLE|NOSCRIPT|SVG|IMG|PICTURE|VIDEO|AUDIO|CANVAS|IFRAME|BUTTON|INPUT|SELECT|TEXTAREA|OPTION|TEMPLATE|FIGURE|NAV|FORM)$/;
  var INLINE = /^(inline|inline-block|contents)$/;

  function hidden(el) {
    if (el.hasAttribute('data-upplasaren') || el.getAttribute('aria-hidden') === 'true' || el.hidden) return true;
    var s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') return true;
    var r = el.getBoundingClientRect();                     // skärmläsartext som "Länk till annan webbplats"
    if (s.position === 'absolute' && r.width <= 2 && r.height <= 2) return true;
    if (/rect\(0(px)?,? ?0(px)?,? ?0(px)?,? ?0(px)?\)/.test(s.clip) || s.clipPath === 'inset(50%)') return true;
    return false;
  }

  /* Ger {text, segs, hash}. segs: [{node, from, to, at}] där text[at..] motsvarar node.data[from..to]. */
  function extract(root) {
    var text = '', segs = [], space = true, brk = false;
    function block() { if (text) brk = true; }
    function walk(el) {
      for (var n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) {
          var d = n.data, i = 0;
          while (i < d.length) {
            var m = /\s+/g; m.lastIndex = i; var ws = m.exec(d);
            var end = ws && ws.index === i ? i + ws[0].length : i;
            if (end > i) { if (!space) { text += ' '; space = true; } i = end; continue; }
            var stop = ws ? ws.index : d.length;
            if (brk) { text = text.replace(/ $/, '') + '\n'; brk = false; space = true; }
            segs.push({node: n, from: i, to: stop, at: text.length});
            text += d.slice(i, stop); space = false; i = stop;
          }
        } else if (n.nodeType === 1) {
          if (SKIP.test(n.tagName) || hidden(n)) continue;
          if (n.tagName === 'BR') { block(); continue; }
          var isBlock = !INLINE.test(getComputedStyle(n).display);
          if (isBlock) block();
          walk(n);
          if (isBlock) block();
        }
      }
    }
    walk(root);
    text = text.replace(/[ \n]+$/, '');
    return {text: text, segs: segs, hash: hash(text)};
  }

  function hash(s) {                                          // FNV-1a, 32 bitar
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8) + '-' + s.length;
  }

  /* Rotelementet enligt kundens inställning: första träffen på selector som innehåller pick (t.ex. h1). */
  function findRoot(cfg) {
    var list = document.querySelectorAll(cfg.root || 'main');
    for (var i = 0; i < list.length; i++) if (!cfg.pick || list[i].querySelector(cfg.pick)) return list[i];
    return null;
  }

  /* Ordens positioner i texten: samma regel (\S+) som ljudgeneratorn använder. */
  function words(text) { var out = [], re = /\S+/g, m; while ((m = re.exec(text))) out.push([m.index, m.index + m[0].length]); return out; }

  /* DOM-intervall för ett textintervall. */
  function range(ex, a, b) {
    function pos(p, end) {
      for (var i = 0; i < ex.segs.length; i++) {
        var s = ex.segs[i], len = s.to - s.from;
        if (p >= s.at && (end ? p <= s.at + len : p < s.at + len)) return [s.node, s.from + (p - s.at)];
      }
      return null;
    }
    var x = pos(a, false), y = pos(b, true);
    if (!x || !y) return null;
    var r = document.createRange(); r.setStart(x[0], x[1]); r.setEnd(y[0], y[1]); return r;
  }

  return {extract: extract, findRoot: findRoot, words: words, range: range, hash: hash};
})();
