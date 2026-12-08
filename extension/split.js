// Delar en text i meningar på samma sätt som webbappen (en mening i taget till rösten, max ca 300 tecken).
// Används både på webbsidan (innehållsskriptet) och i röstmotorns dokument.
(() => {
  if (globalThis.UplSplit) return;
  // "kl. 10", "t.ex. mjölk", "s. 45": punkten efter en förkortning är inget meningsslut när nästa ord börjar med liten bokstav eller siffra
  const ABBR_DOT = /(?<![\p{L}\p{N}])(?:kl|ca|nr|s|sid|kap|v|tel|t\.\s?ex|bl\.\s?a|d\.\s?v\.\s?s|dvs|o\.\s?s\.\s?v|osv|m\.\s?m|etc|resp|ev|inkl|exkl|fr\.\s?o\.\s?m|t\.\s?o\.\s?m)$/iu;
  function nextEnd(t, from) {
    const re = /[.!?…]+["”’»)\]]*(?=\s)|\n/g; re.lastIndex = from; let m;
    while ((m = re.exec(t))) {
      if (m[0] === '.' && /^[ \t]+[\p{Ll}\p{N}]/u.test(t.slice(m.index + 1, m.index + 8)) && ABBR_DOT.test(t.slice(Math.max(from, m.index - 12), m.index))) continue;
      return m.index + m[0].length;
    }
    return t.length;
  }
  const longCut = (t, from) => { let e = from + 300; const c = t.charCodeAt(e); if (c >= 0xDC00 && c <= 0xDFFF) e++; return e; };
  function sentenceEnd(t, from) {
    let end = nextEnd(t, from);
    if (end - from > 300) { const sp = t.lastIndexOf(' ', from + 300); end = sp > from ? sp : longCut(t, from); }
    return end;
  }
  // Returnerar [{p, end}] – bitar utan bokstäver eller siffror hoppas över
  function sentences(t) {
    const out = []; let p = 0;
    for (;;) {
      while (p < t.length && /\s/.test(t[p])) p++;
      if (p >= t.length) break;
      let end = sentenceEnd(t, p);
      if (end <= p) end = p + 1;
      // ta inte med blanktecken i slutet
      let e = end; while (e > p && /\s/.test(t[e - 1])) e--;
      if (/[\p{L}\p{N}]/u.test(t.slice(p, e))) out.push({p, end: e});
      p = end;
    }
    return out;
  }
  globalThis.UplSplit = {sentences};
})();
