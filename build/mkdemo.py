"""Gör ljud och ordtider för demosidorna (upplasaren.se/webb/<kommun>). Körs på egen dator, inte vid bygget.

Uttalet tas från Uppläsarens egen motor (index.html i testläge, via Playwright), så demon låter exakt som appen.
Ljudet görs med Piper i Python, som också ger hur länge varje fonem varar. Ur det räknas varje ords starttid ut.

Användning:
  python3 build/mkdemo.py --voice <sv_SE-nst-medium.onnx> [--dummy <liten.onnx>] [slug ...]
Skriver build/demos/<slug>.mp3 och build/demos/<slug>.json.
"""
import argparse, json, pathlib, re, subprocess, sys, tempfile, time
import numpy as np

H = pathlib.Path(__file__).resolve().parent
ROOT = H.parent
DEMOS = H / 'demos'
SPACE_ID, BOS, EOS, PAD = 3, 1, 2, 0
SENT_GAP, PARA_GAP = 0.30, 0.65          # sekunder tystnad mellan meningar och stycken


def sentences(text):
    """Delar texten i meningar. Ger (start, slut, nytt_stycke) som teckenpositioner i texten."""
    out, pos = [], 0
    for para in re.finditer(r'[^\n]+', text):
        first = True
        for m in re.finditer(r'[^.!?…]+(?:[.!?…]+|$)', para.group()):
            s = para.start() + m.start(); e = para.start() + m.end()
            seg = text[s:e]
            lead = len(seg) - len(seg.lstrip()); s += lead
            e = s + len(text[s:e].rstrip())
            if e > s:
                out.append((s, e, first and bool(out))); first = False
    return out


def phoneme_ids(chunks, voice_json, dummy):
    """Fonem-id:n för varje mening, från Uppläsarens egen motor."""
    from playwright.sync_api import sync_playwright
    cat = [{'key': 'sv_SE-nst-medium', 'name': 'nst', 'quality': 'medium', 'onnx': 'v/x.onnx', 'size': 0}]
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--disable-features=WebAssemblyTrapHandler'])
        ctx = b.new_context()
        ctx.add_init_script('window.UPPLASAREN_TEST=' + json.dumps({'catalog': cat, 'base': 'https://huggingface.co/x/'}))
        ctx.route('https://huggingface.co/**', lambda r: r.fulfill(
            status=200, headers={'Access-Control-Allow-Origin': '*'},
            body=voice_json.read_bytes() if r.request.url.endswith('.json') else dummy.read_bytes()))
        pg = ctx.new_page(); pg.goto((ROOT / 'index.html').as_uri()); time.sleep(1.5)
        pg.click('#dlBtn')
        for _ in range(400):
            if not pg.is_visible('#dl') and not pg.is_disabled('#play'): break
            time.sleep(0.25)
        else:
            sys.exit('Motorn i index.html startade inte')
        ids = [pg.evaluate('t => window.__ids(t, false)', c)['mine'] for c in chunks]
        b.close()
    return ids


def word_starts(ids, samples):
    """Starttid (i sampel) för varje talat ord: ord skiljs åt av mellanslagsfonemet."""
    cum = np.concatenate([[0], np.cumsum(samples)])
    starts, new = [], True
    for i, x in enumerate(ids):
        if x == SPACE_ID: new = True; continue
        if x in (BOS, EOS, PAD): continue
        if new: starts.append(int(cum[i])); new = False
    return starts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--voice', required=True, type=pathlib.Path)
    ap.add_argument('--dummy', type=pathlib.Path, help='liten onnx-fil så att motorn startar utan att läsa in hela rösten')
    ap.add_argument('slugs', nargs='*')
    a = ap.parse_args()
    from piper_tts import PiperVoice
    voice = PiperVoice.load(str(a.voice), include_alignments=True)
    sr = voice.config.sample_rate
    inf = json.loads(pathlib.Path(str(a.voice) + '.json').read_text()).get('inference', {})
    from piper_tts.voice import SynthesisConfig
    cfg = SynthesisConfig(noise_scale=inf.get('noise_scale', 0.667), length_scale=inf.get('length_scale', 1.0),
                          noise_w_scale=inf.get('noise_w', 0.8))
    demos = json.loads((DEMOS / 'demos.json').read_text())
    for d in demos:
        if a.slugs and d['slug'] not in a.slugs: continue
        text = d['text']; sents = sentences(text)
        ids = phoneme_ids([text[s:e] for s, e, _ in sents], pathlib.Path(str(a.voice) + '.json'), a.dummy or a.voice)
        pcm, words, t, approx = [], [], 0.0, 0
        for (s, e, para), sid in zip(sents, ids):
            if pcm:
                gap = PARA_GAP if para else SENT_GAP
                pcm.append(np.zeros(int(gap * sr), dtype=np.float32)); t += gap
            audio, samples = voice.phoneme_ids_to_audio(sid, cfg, include_alignments=True)
            audio = np.asarray(audio, dtype=np.float32).reshape(-1)
            toks = [(s + m.start(), s + m.end()) for m in re.finditer(r'\S+', text[s:e])]
            starts = word_starts(sid, samples) if samples is not None else []
            if len(starts) == len(toks):
                times = [t + x / sr for x in starts]
            else:                            # siffror och förkortningar blir fler talade ord: fördela efter längd
                approx += 1
                w = np.array([te - ts + 1 for ts, te in toks], dtype=float)
                times = list(t + len(audio) / sr * np.concatenate([[0], np.cumsum(w)[:-1]]) / w.sum())
            words += [{'s': ts, 'e': te, 't': round(float(tt), 3)} for (ts, te), tt in zip(toks, times)]
            pcm.append(audio); t += len(audio) / sr
        pcm = np.concatenate(pcm)
        peak = float(np.abs(pcm).max()) or 1.0
        pcm = (pcm * min(0.95 / peak, 4.0) * 32767).astype(np.int16)
        with tempfile.NamedTemporaryFile(suffix='.raw') as f:
            f.write(pcm.tobytes()); f.flush()
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(sr), '-ac', '1', '-i', f.name,
                            '-codec:a', 'libmp3lame', '-b:a', '64k', str(DEMOS / f"{d['slug']}.mp3")], check=True)
        (DEMOS / f"{d['slug']}.json").write_text(json.dumps({'text': text, 'duration': round(t, 2), 'words': words}, ensure_ascii=False))
        print(f"{d['slug']}: {t:.1f} s, {len(words)} ord, {len(sents)} meningar ({approx} med uppskattade ordtider)")


if __name__ == '__main__':
    main()
