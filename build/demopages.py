"""Demosidor för uppläsningsknappen: upplasaren.se/webb/<kommun>.

Varje sida läser upp en del av kommunens egen startsida med Uppläsarens röst. Ljudet är gjort i förväg
(build/mkdemo.py), så besökaren laddar inte ner någon röst. Sidorna indexeras inte och står inte i sitemap.xml.
Används av build/pages.sh:  python3 build/demopages.py dist
"""
import html, json, pathlib, shutil, sys

H = pathlib.Path(__file__).resolve().parent
DEMOS = H / 'demos'
CFG = json.loads((H / 'config.json').read_text())
EMAIL = CFG.get('contactEmail', '')

CSS = """*{box-sizing:border-box;scrollbar-width:none}*::-webkit-scrollbar{display:none}
body{margin:0;background:#FBF6E9;color:#1F2937;font:18px/1.65 "Segoe UI",system-ui,-apple-system,Arial,sans-serif}
main{max-width:760px;margin:28px auto;background:#fff;border-radius:16px;padding:28px 32px 36px;box-shadow:0 2px 12px rgba(0,0,0,.06)}
.brand{font-weight:700;color:#2563EB;font-size:18px}
h1{font-size:30px;line-height:1.2;margin:10px 0 8px}
.lead{font-size:19px;margin:0 0 18px}
.player{display:flex;align-items:center;gap:14px;flex-wrap:wrap;background:#EFF6FF;border:2px solid #BFD3FE;border-radius:14px;padding:14px 16px;margin:8px 0 18px}
.play{font:inherit;font-weight:700;font-size:19px;padding:12px 22px;border-radius:12px;border:0;background:#2563EB;color:#fff;cursor:pointer;min-width:150px}
.play:focus-visible,.btn:focus-visible{outline:3px solid #1D4ED8;outline-offset:3px}
.bar{flex:1;min-width:140px;height:8px;background:#DBEAFE;border-radius:4px;overflow:hidden}
.bar i{display:block;height:100%;width:0;background:#2563EB}
.time{font-variant-numeric:tabular-nums;color:#374151;font-size:15px}
.text{white-space:pre-wrap;font-size:20px;line-height:1.8;border-left:4px solid #E5E7EB;padding:2px 0 2px 16px;margin:0}
.w{border-radius:4px;cursor:pointer}
.w.cur{background:#FDE68A;box-shadow:0 0 0 2px #FDE68A}
.src{color:#4B5563;font-size:15px;margin:10px 0 0}
video{display:block;width:100%;height:auto;border-radius:12px;border:2px solid #E5E7EB;margin:6px 0 4px;background:#F3F4F6}
h2{font-size:22px;margin:30px 0 6px}
ul{padding-left:22px}li{margin:6px 0}
.btns{display:flex;gap:10px;flex-wrap:wrap;margin:24px 0 6px}
.btn{display:inline-block;padding:11px 18px;border-radius:10px;border:2px solid #CBD5E1;background:#F8FAFC;color:#1F2937;text-decoration:none;font-weight:600}
.btn.primary{background:#2563EB;border-color:#2563EB;color:#fff}
@media (max-width:600px){main{margin:0;border-radius:0;padding:20px 18px 30px}h1{font-size:25px}.text{font-size:18px}}"""

JS = """(function(){
var D=JSON.parse(document.getElementById('data').textContent),a=document.getElementById('aud'),b=document.getElementById('play'),
bar=document.querySelector('.bar i'),tm=document.getElementById('tm'),box=document.getElementById('txt'),W=D.words,sp=[],cur=-1,raf=0;
var t=D.text,p=0;box.textContent='';
W.forEach(function(w,i){if(w.s>p)box.appendChild(document.createTextNode(t.slice(p,w.s)));var s=document.createElement('span');s.className='w';s.textContent=t.slice(w.s,w.e);s.dataset.i=i;box.appendChild(s);sp.push(s);p=w.e});
if(p<t.length)box.appendChild(document.createTextNode(t.slice(p)));
function f(x){x=Math.max(0,Math.floor(x));return Math.floor(x/60)+':'+('0'+x%60).slice(-2)}
function mark(i){if(i===cur)return;if(cur>=0)sp[cur].classList.remove('cur');cur=i;if(i>=0)sp[i].classList.add('cur')}
function at(x){var k=-1;for(var i=0;i<W.length&&W[i].t<=x+0.05;i++)k=i;return k}
function tick(){var x=a.currentTime;mark(at(x));bar.style.width=(100*x/D.duration)+'%';tm.textContent=f(x)+' / '+f(D.duration);if(!a.paused)raf=requestAnimationFrame(tick)}
function label(){b.textContent=a.paused?(a.currentTime>0&&!a.ended?'\\u25B6 Fortsätt':'\\u25B6 Lyssna'):'\\u275A\\u275A Paus'}
b.addEventListener('click',function(){if(a.paused){if(a.ended)a.currentTime=0;a.play()}else a.pause()});
a.addEventListener('play',function(){label();cancelAnimationFrame(raf);tick()});
a.addEventListener('pause',function(){label();tick()});
a.addEventListener('ended',function(){label();mark(-1)});
box.addEventListener('click',function(e){var i=e.target.dataset&&e.target.dataset.i;if(i===undefined)return;a.currentTime=W[+i].t;if(a.paused)a.play();else tick()});
tm.textContent='0:00 / '+f(D.duration);label();
})();"""


def page(d, data):
    k, g = html.escape(d['kommun']), html.escape(d['genitiv'])
    title = f"Så kan {d['genitiv']} webbplats låta – Uppläsaren"
    payload = json.dumps(data, ensure_ascii=False).replace('<', '\\u003c').replace('>', '\\u003e').replace('&', '\\u0026')
    mail = (f'<a class="btn primary" href="mailto:{EMAIL}?subject={html.escape("Uppläsning för " + d["kommun"])}">'
            f'<!--email_off-->Mejla {EMAIL}<!--/email_off--></a>') if EMAIL else ''
    vid = ''
    if (DEMOS / f"{d['slug']}-video.mp4").exists():
        vid = (f'<p class="lead">Videon visar knappen på en riktig sida på {html.escape(d["host"])}. Knappen är inte installerad hos er, '
               f'den lades in i vår egen webbläsare för inspelningen.</p>'
               f'<video controls preload="metadata" playsinline poster="/webb/{d["slug"]}-poster.jpg" src="/webb/{d["slug"]}-video.mp4"></video>')
    return f"""<!doctype html>
<html lang="sv">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="robots" content="noindex, nofollow">
<title>{html.escape(title)}</title>
<style>{CSS}</style>
</head>
<body>
<main>
<span class="brand">🔊 Uppläsaren</span>
<h1>Så kan {g} webbplats låta</h1>
{vid}
<h2>Prova själv</h2>
<p class="lead">Tryck på Lyssna. Ordet som läses markeras, och du kan trycka på ett ord för att hoppa dit.</p>
<div class="player"><button class="play" id="play" type="button">▶ Lyssna</button><div class="bar"><i></i></div><span class="time" id="tm"></span></div>
<audio id="aud" src="/webb/{d['slug']}.mp3" preload="metadata"></audio>
<p class="text" id="txt">{html.escape(data['text'])}</p>
<p class="src">Texten kommer från {html.escape(d['host'])} den {html.escape(d['hamtad'])}. Rösten är Uppläsarens svenska röst.</p>
<h2>Så är tjänsten tänkt att fungera</h2>
<p>Uppläsaren för webbplatser är under uppbyggnad. Det här är planen:</p>
<ul>
<li>Ni lägger in en rad kod på webbplatsen. Då får varje sida en Lyssna-knapp.</li>
<li>Ljudet görs i förväg och uppdateras när sidan ändras. Besökaren behöver inte ladda ner något.</li>
<li>Knappen sätter inga kakor och spårar inte besökarna.</li>
<li>Ni betalar ett fast pris per år, oavsett hur mycket knappen används.</li>
</ul>
<p>Vi söker några kommuner som vill prova tjänsten som pilot. Skriv till oss om {k} vill vara med.</p>
<div class="btns">{mail}<a class="btn" href="/">Om Uppläsaren</a></div>
</main>
<script type="application/json" id="data">{payload}</script>
<script>{JS}</script>
</body>
</html>
"""


def main(out):
    out = pathlib.Path(out) / 'webb'; out.mkdir(parents=True, exist_ok=True)
    n = 0
    for d in json.loads((DEMOS / 'demos.json').read_text()):
        mp3, js = DEMOS / f"{d['slug']}.mp3", DEMOS / f"{d['slug']}.json"
        if not (mp3.exists() and js.exists()):
            print('demo saknar ljud, hoppar över:', d['slug']); continue
        data = json.loads(js.read_text())
        if data['text'] != d['text']:
            sys.exit(f"{d['slug']}: texten i demos.json har ändrats sedan ljudet gjordes. Kör build/mkdemo.py igen.")
        (out / f"{d['slug']}.html").write_text(page(d, data))
        shutil.copy(mp3, out / f"{d['slug']}.mp3"); n += 1
        for extra in (f"{d['slug']}-video.mp4", f"{d['slug']}-poster.jpg"):
            if (DEMOS / extra).exists(): shutil.copy(DEMOS / extra, out / extra)
    print(f'{n} demosidor')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'dist')
