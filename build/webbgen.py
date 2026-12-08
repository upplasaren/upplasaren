"""Uppläsaren för webbplatser: gör ljud och ordtider för en kunds sidor.

Texten ska vara exakt den som webb/extract.js läser ut ur sidan (samma kontrollsumma), annars
visar knappen inget. Uttalet kommer från Uppläsarens motor (index.html) och ljudet från Piper.

  python3 build/webbgen.py --site storfors --voice <onnx> --dummy <liten.onnx> /sökväg/på/sajten=textfil.txt ...

Skriver webb/sites/<site>/<id>.mp3, <id>.json och index.json (sökväg -> id, kontrollsumma, längd).
"""
import argparse, hashlib, json, pathlib, re, subprocess, sys, tempfile
import numpy as np

H = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(H))
import mkdemo  # phoneme_ids, word_starts

SITES = H.parent / 'webb' / 'sites'
SENT_GAP, PARA_GAP = 0.30, 0.55


def fnv(s):
    h = 0x811c9dc5
    for ch in s.encode('utf-16-le').decode('utf-16-le'):
        for unit in ([ord(ch)] if ord(ch) < 0x10000 else [0xD800 + ((ord(ch) - 0x10000) >> 10), 0xDC00 + ((ord(ch) - 0x10000) & 0x3FF)]):
            h ^= unit; h = (h * 0x01000193) & 0xFFFFFFFF
    return f'{h:08x}-{len(s.encode("utf-16-le")) // 2}'


def chunks(text):
    """Meningar: varje rad för sig, och inom raden efter . ! ? … följt av mellanslag och versal eller siffra."""
    out = []
    for line in re.finditer(r'[^\n]+', text):
        start, first = line.start(), True
        for part in re.split(r'(?<=[.!?…])\s+(?=[A-ZÅÄÖÉ0-9"”“])', line.group()):
            s = text.index(part, start); e = s + len(part); start = e
            if part.strip():
                out.append((s, e, first and bool(out))); first = False
    return out


def synth_page(voice, cfg, sr, text, voice_json, dummy):
    parts = chunks(text)
    ids = mkdemo.phoneme_ids([text[s:e] for s, e, _ in parts], voice_json, dummy)
    pcm, times, t, approx = [], [], 0.0, 0
    for (s, e, para), sid in zip(parts, ids):
        if pcm:
            gap = PARA_GAP if para else SENT_GAP
            pcm.append(np.zeros(int(gap * sr), dtype=np.float32)); t += gap
        audio, samples = voice.phoneme_ids_to_audio(sid, cfg, include_alignments=True)
        audio = np.asarray(audio, dtype=np.float32).reshape(-1)
        toks = [(m.start(), m.end()) for m in re.finditer(r'\S+', text[s:e])]
        starts = mkdemo.word_starts(sid, samples) if samples is not None else []
        if len(starts) == len(toks):
            times += [t + x / sr for x in starts]
        else:                                    # siffror och förkortningar blir fler talade ord: fördela efter längd
            approx += 1
            w = np.array([b - a + 1 for a, b in toks], dtype=float)
            times += list(t + len(audio) / sr * np.concatenate([[0], np.cumsum(w)[:-1]]) / w.sum())
        pcm.append(audio); t += len(audio) / sr
    pcm = np.concatenate(pcm)
    peak = float(np.abs(pcm).max()) or 1.0
    return (pcm * min(0.95 / peak, 4.0) * 32767).astype(np.int16), [round(float(x), 3) for x in times], t, approx, len(parts)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--site', required=True)
    ap.add_argument('--voice', required=True, type=pathlib.Path)
    ap.add_argument('--dummy', type=pathlib.Path)
    ap.add_argument('pages', nargs='+', help='/sökväg=textfil')
    a = ap.parse_args()
    from piper_tts import PiperVoice
    from piper_tts.voice import SynthesisConfig
    voice = PiperVoice.load(str(a.voice), include_alignments=True)
    sr = voice.config.sample_rate
    inf = json.loads(pathlib.Path(str(a.voice) + '.json').read_text()).get('inference', {})
    cfg = SynthesisConfig(noise_scale=inf.get('noise_scale', 0.667), length_scale=inf.get('length_scale', 1.0), noise_w_scale=inf.get('noise_w', 0.8))
    out = SITES / a.site; out.mkdir(parents=True, exist_ok=True)
    idx_path = out / 'index.json'
    index = json.loads(idx_path.read_text()) if idx_path.exists() else {}
    index.setdefault('pages', {})
    index['config'] = json.loads((out / 'config.json').read_text())   # var på sidan texten finns
    for spec in a.pages:
        path, f = spec.split('=', 1)
        text = pathlib.Path(f).read_text()
        h = fnv(text)
        pid = hashlib.sha1(path.encode()).hexdigest()[:12]
        pcm, times, dur, approx, n = synth_page(voice, cfg, sr, text, pathlib.Path(str(a.voice) + '.json'), a.dummy or a.voice)
        nwords = len(re.findall(r'\S+', text))
        assert len(times) == nwords, (len(times), nwords)
        with tempfile.NamedTemporaryFile(suffix='.raw') as tf:
            tf.write(pcm.tobytes()); tf.flush()
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(sr), '-ac', '1', '-i', tf.name,
                            '-codec:a', 'libmp3lame', '-b:a', '56k', str(out / f'{pid}.mp3')], check=True)
        (out / f'{pid}.json').write_text(json.dumps({'hash': h, 'duration': round(dur, 2), 't': times}, separators=(',', ':')))
        index['pages'][path] = {'id': pid, 'hash': h, 'duration': round(dur, 1)}
        print(f'{path}: {h}, {dur:.0f} s, {nwords} ord, {n} meningar ({approx} med uppskattade ordtider)')
    idx_path.write_text(json.dumps(index, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
