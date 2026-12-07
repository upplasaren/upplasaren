import re, json, gzip, base64, pathlib, piper_tts
H = pathlib.Path(__file__).parent
from piper_tts.phonemize_espeak import EspeakPhonemizer
p = EspeakPhonemizer(piper_tts.__path__[0] + '/espeak-ng-data')
V = 'aeiouyøœɑɔɛɪɵʉʊəʏ'
INV = set(' abdefhijklmnoprstuvwxyøŋœɑɔɕɖəɛɡɧɪɭɳɵʂʃʈʉʊʲˈˌː')
def clean(ipa):
    ipa = ipa.split(',')[0].strip().strip('/')
    ipa = ipa.replace('²', '').replace('g', 'ɡ').replace('ä', 'ɛ').replace('w', 'v').replace('x', 'k').replace('ʏ', 'y')
    ipa = re.sub(r'([^' + V + r'ˈˌ])ː', r'\1', ipa)          # espeak markerar inte långa konsonanter
    if 'ˈ' not in ipa:                                          # enstaviga ord saknar betoning i listan
        ipa = re.sub('([' + V + '])', 'ˈ\\1', ipa, count=1)
    # obetonat slut-e uttalas svagt (ə), som rösten är tränad på: förkläde, flickorna, smeten
    parts = ipa.split('ˈ', 1)
    if len(parts) == 2:
        head, tail = parts
        m = re.match('[^' + V + ']*[' + V + ']ː?', tail)
        if m:
            nuc, rest = tail[:m.end()], tail[m.end():]
            rest = re.sub('ɛ(?!ː)(?=[nrtlsd]{0,2}$)', 'ə', rest)
            rest = re.sub('ɛ(?!ː)(?=[nrtls][' + V + '])', 'ə', rest)
            ipa = head + 'ˈ' + nuc + rest
    # Sje-ljudet skrivs som espeak gör (sx), inte ɧ som rösten aldrig tränats på
    ipa = ipa.replace('ɧ', 'sx')
    # Rösten låter bättre med r + konsonant än med svenska retroflexer (kartan: kˈɑːrtan, inte kˈɑːʈan)
    ipa = re.sub('[ʈɖɳʂɭ]+', lambda m: 'r' + m.group(0).translate(str.maketrans('ʈɖɳʂɭ', 'tdnsl')), ipa)
    # -ör i lånord låter rätt med kort öppet ö (frisör: frɪsˈœr)
    if len(re.findall('[' + V + ']+', ipa)) >= 2:
        ipa = re.sub('ˈøːr$', 'ˈœr', ipa)
    return ipa
def syl(ipa):
    s = re.sub(r'ː', '', ipa); out = []; n = 0; i = 0
    stress = None
    for ch in s:
        if ch == 'ˈ': stress = n
        if ch in V:
            if not out or not out[-1]: n += 1
            out.append(True)
        else: out.append(False)
    return n, stress
d = {}
for l in open(H / 'ipa-dict-sv.txt', encoding='utf-8'):
    k, v = l.rstrip('\n').split('\t', 1)
    if not re.fullmatch(r'[a-zåäöéü]+', k): continue
    c = clean(v)
    if 'ˈ' not in c or not set(c) <= INV: continue
    # Folkets lexikon: verb står i infinitiv men uttalet är presens (köpa -> "köper"). Rätta och lägg till presens.
    present = None
    if k[-1] in 'aåeioö' and c.endswith('r') and not k.endswith('r'):
        if k.endswith('a') and (c.endswith('ɛr') or c.endswith('ər')):
            present, c = (k[:-1] + 'er', c), c[:-2] + 'a'
        elif k.endswith('ra'):
            present, c = (k[:-1], c), c + 'a'
        else:
            present, c = (k + 'r', c), c[:-1]
    d[k] = c
    if present and present[0] not in d:
        d[present[0]] = present[1]
words = list(d)
# Jämför mot samma espeak (WebAssembly) som körs i webbläsaren, inte Pythons nyare version.
import subprocess
from piper_tts.phoneme_ids import DEFAULT_PHONEME_ID_MAP as IDMAP
REV = {v[0]: k for k, v in IDMAP.items()}
out = json.loads(subprocess.run(['node', str(H / 'wasm_espeak.cjs')], input=json.dumps(words), capture_output=True, text=True, check=True).stdout)
assert len(out) == len(words), (len(out), len(words))
res = {w: ''.join(REV.get(i, '') for i in ids if i not in (0, 1, 2)).strip() for w, ids in zip(words, out)}
ESPEAK_INV = set(''.join(res.values()))
json.dump(sorted(ESPEAK_INV), open(H / 'espeak_inventory.json', 'w'), ensure_ascii=False)
lex = {}
VOWELONLY = {}
for w, ipa in d.items():
    n1, s1 = syl(ipa); n2, s2 = syl(res[w])
    def nucleus(x):
        if 'ˈ' not in x: return None
        m = re.search('[' + V + ']ː?', x.split('ˈ', 1)[1]); return m.group(0) if m else None
    if len(w) <= 3 or 'ˈ' not in res[w]:      # småord (och, på, ta …) sköter espeak bäst
        continue
    consonant_bug = 'x' in res[w] and 'x' not in ipa          # espeaks ch-ljud i t.ex. "recension"
    if consonant_bug or (n1 >= 2 and (s1 != s2 or n1 != n2)) or (n1 >= 1 and nucleus(ipa) != nucleus(res[w])):
        lex[w] = ipa
        if not (n1 >= 2 and (s1 != s2 or n1 != n2)): VOWELONLY[w] = (ipa, res[w])
print('ord i ordlistan:', len(d), '| betoning skiljer:', len(lex))
for w in ['station','information','sked','chef','frisör','kartan','karta','konkurrent','barnslig','recension','recensionen','tjock','redskap','hand','kök','förkläde','noggrann','specifik','hygien','smet','flicka','pojke','köpa','köper','tänka','tänker','anföra','anför','anta','antar','avgå','avgår','klimat','spontan','resultat','kultur','recept','minut','procent','analys','tomat','elev','kritik','transport','hygien','salt','pasta','vatten','kokar','flicka']:
    print(f'{w:10} lista={d.get(w)}  espeak={res.get(w)}  -> {"RÄTTAS" if w in lex else "-"}')
full = {w: (ipa if w in lex else '=' + ipa) for w, ipa in d.items()}
full.pop('förtrycka', None)
import random; random.seed(3)
print('bara vokal:', len(VOWELONLY))
for w in random.sample(sorted(VOWELONLY), 50): print(f'  {w:14} lista={VOWELONLY[w][0]:16} espeak={VOWELONLY[w][1]}')
raw = json.dumps(full, ensure_ascii=False, separators=(',', ':')).encode()
open(H / 'lex.json.gz.b64', 'w').write(base64.b64encode(gzip.compress(raw, 9, mtime=0)).decode())
print('storlek', len(raw)//1024, 'KB ->', len(open(H / 'lex.json.gz.b64').read())//1024, 'KB')
