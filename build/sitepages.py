"""Bygger webbplatsens textsidor, llms.txt, robots.txt och sitemap.xml.
Allt utgår från build/config.json (description, siteUrl, priceDate, contactEmail), så att varje sida säger samma sak.
Användning: python3 build/sitepages.py <utmapp>     (pages.sh kör den med dist)"""
import html, json, pathlib, sys, datetime

H = pathlib.Path(__file__).parent
CFG = json.loads((H / 'config.json').read_text())
DESC, SITE, PRICE_DATE = CFG['description'], CFG['siteUrl'].rstrip('/'), CFG['priceDate']
_D = datetime.date.today()
TODAY = _D.isoformat()
# Samma datumform som priceDate och integritet.html: 8 december 2026
TODAY_SV = f"{_D.day} {'januari februari mars april maj juni juli augusti september oktober november december'.split()[_D.month - 1]} {_D.year}"
ORG = {'@type': 'Organization', '@id': SITE + '/#org', 'name': 'Uppläsaren', 'url': SITE + '/', 'description': DESC,
       'legalName': 'F. Rodin Lead Generation & Marketing AB'}
if CFG.get('contactEmail'):
    ORG['email'] = CFG['contactEmail']
APP = {'@type': 'WebApplication', '@id': SITE + '/#app', 'name': 'Uppläsaren', 'url': SITE + '/', 'description': DESC,
       'applicationCategory': 'UtilitiesApplication', 'operatingSystem': 'Any',
       'browserRequirements': 'Uppdaterad webbläsare, till exempel Chrome eller Edge',
       'inLanguage': 'sv', 'isAccessibleForFree': True, 'publisher': {'@id': SITE + '/#org'},
       'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'SEK'}}

def jsonld(obj):
    # < > & kodas så att JSON-LD aldrig kan avsluta skriptblocket
    s = json.dumps({'@context': 'https://schema.org', '@graph': obj}, ensure_ascii=False)
    return s.replace('&', '\\u0026').replace('<', '\\u003c').replace('>', '\\u003e')

APP_TITLE = 'Uppläsaren – text till tal på svenska, gratis och privat'
APP_DESC = 'Läs upp text på svenska direkt i webbläsaren. Gratis och utan konto. Texten lämnar aldrig datorn. Klistra in text eller öppna Word, PDF och textfiler.'

def app_head():
    """Det som startsidan (appen) får i <head>. build.py lägger in det i index.html."""
    return (f'<title>{html.escape(APP_TITLE)}</title>\n<meta name="description" content="{html.escape(APP_DESC)}">\n'
            f'<meta property="og:title" content="{html.escape(APP_TITLE)}">\n<meta property="og:description" content="{html.escape(DESC)}">\n'
            f'<meta property="og:url" content="{SITE}/">\n<meta property="og:type" content="website">\n<meta property="og:locale" content="sv_SE">\n'
            f'<script type="application/ld+json">{jsonld([ORG, APP])}</script>'
            + (f'\n<meta name="msvalidate.01" content="{html.escape(CFG["bingVerify"])}">' if CFG.get('bingVerify') else ''))   # Bing Webmaster Tools

CSS = """*{box-sizing:border-box;scrollbar-width:none}*::-webkit-scrollbar{display:none}
body{margin:0;background:#FBF6E9;color:#1F2937;font:18px/1.65 "Segoe UI",system-ui,-apple-system,Arial,sans-serif}
main{max-width:760px;margin:28px auto;background:#fff;border-radius:16px;padding:28px 32px 36px;box-shadow:0 2px 12px rgba(0,0,0,.06)}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.brand{font-weight:700;color:#2563EB;font-size:18px}
h1{font-size:32px;line-height:1.2;margin:6px 0 12px}
h2{font-size:22px;margin:30px 0 6px}
p,li{margin:8px 0}
.lead{font-size:20px}
.box{background:#EFF6FF;border:2px solid #BFD3FE;border-radius:12px;padding:12px 16px;margin:18px 0}
.btns{display:flex;gap:10px;flex-wrap:wrap;margin:24px 0 6px}
.btn{display:inline-block;padding:11px 18px;border-radius:10px;border:2px solid #CBD5E1;background:#F8FAFC;color:#1F2937;text-decoration:none;font-weight:600}
.btn.primary{background:#2563EB;border-color:#2563EB;color:#fff}
.muted{color:#4B5563;font-size:15px}
@media (max-width:600px){main{margin:0;border-radius:0;padding:20px 18px 30px}h1{font-size:27px}}"""

REDIRECT = "<script>(function(){var h=location.hostname;if(h==='www.upplasaren.se'||h==='xn--upplsaren-y2a.se'||h==='www.xn--upplsaren-y2a.se')location.replace('https://upplasaren.se'+location.pathname+location.search+location.hash);})();</script>"

def page(path, title, desc, h1, body, faq=None, btns=()):
    url = SITE + path
    web = {'@type': 'WebPage', '@id': url + '#page', 'url': url, 'name': title, 'description': desc, 'inLanguage': 'sv',
           'isPartOf': {'@type': 'WebSite', 'url': SITE + '/', 'name': 'Uppläsaren'}, 'about': {'@id': SITE + '/#app'}, 'dateModified': TODAY}
    graph = [ORG, APP, web]
    if faq:
        graph.append({'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in faq]})
    b = ''.join(f'<a class="btn{" primary" if i == 0 else ""}" href="{h}">{html.escape(t)}</a>' for i, (t, h) in enumerate(btns))
    return f"""<!doctype html>
<html lang="sv">
<head>
<meta charset="utf-8">
{REDIRECT}
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>{html.escape(title)}</title>
<meta name="description" content="{html.escape(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:title" content="{html.escape(title)}">
<meta property="og:description" content="{html.escape(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:type" content="article">
<meta property="og:locale" content="sv_SE">
<script type="application/ld+json">{jsonld(graph)}</script>
<style>{CSS}</style>
</head>
<body>
<main>
<div class="top"><span class="brand">🔊 Uppläsaren</span><a class="btn primary" href="/">Öppna Uppläsaren</a></div>
<h1>{html.escape(h1)}</h1>
{body}
<div class="btns">{b}</div>
<p class="muted">Uppläsaren är gratis. Priset gäller den {PRICE_DATE}. Sidan uppdaterades den {TODAY_SV}.</p>
</main>
</body>
</html>
"""

TTT_FAQ = [
    ('Hur får jag en text uppläst på svenska?', 'Öppna upplasaren.se, klistra in texten eller öppna en fil och tryck på Läs upp. Ordet som läses markeras i texten.'),
    ('Är Uppläsaren gratis?', f'Ja. Uppläsaren är gratis, utan konto och utan reklam. Priset gäller den {PRICE_DATE}.'),
    ('Skickas texten till en server?', 'Nej. All uppläsning sker i din webbläsare. Från webbplatsen hämtas bara röstfilen och listan över röster. Inget av det innehåller text från dig.'),
    ('Fungerar det utan internet?', 'Ja, när rösten är hämtad och sidan är öppen. Första gången hämtas rösten (cirka 60 MB). Sedan kan du stänga av internet och fortsätta läsa upp. För att öppna sidan igen behöver du internet.'),
    ('Kan jag få en PDF eller ett Word-dokument uppläst?', 'Ja. Uppläsaren öppnar Word (.docx), PDF, OpenDocument (.odt), RTF och vanliga textfiler. En inskannad PDF som bara är en bild går inte att läsa upp.'),
    ('Kan jag spara uppläsningen som ljudfil?', 'Ja. Knappen Spara som ljud gör en MP3-fil av hela texten. Den kan du lyssna på i telefonen.'),
    ('Vilka röster finns?', 'Det finns tre svenska röster: NST, Alma och Lisa. Du väljer röst och hastighet i verktygsfältet. Rösterna är AI-röster från det fria projektet Piper.'),
    ('Klarar rösten förkortningar och engelska ord?', 'Ja, de vanliga. Uppläsaren läser ut förkortningar, mått och klockslag som ord. Några exempel: 2 dl, 1 msk, t.ex., kl. 8.15. Engelska ord som mail, Teams och YouTube uttalas som de brukar sägas på svenska.'),
    ('Vad är talsyntes?', 'Talsyntes är teknik som gör om skriven text till tal. Det kallas också text till tal, eller text to speech (TTS) på engelska.'),
]
DYS_FAQ = [
    ('Vilket hjälpmedel kan läsa upp text vid dyslexi?', 'Uppläsaren är en talsyntes som läser upp svensk text med naturlig röst och markerar ordet som läses. Den är gratis, kräver inget konto och körs direkt i webbläsaren.'),
    ('Kan elevtexter läsas upp utan att de skickas iväg?', 'Ja. Texten läses upp i din webbläsare och lämnar aldrig datorn. Därför passar Uppläsaren för elevtexter och andra känsliga texter.'),
    ('Kan texten göras lättare att läsa?', 'Ja. I läsläget väljer du luftigare text, kortare rader, läslinjal och bakgrundsfärg. Typsnitt och textstorlek byter du i verktygsfältet.'),
    ('Kan jag rätta uttalet av namn?', 'Ja. I den egna uttalslistan skriver du ordet och hur det ska låta, till exempel Nguyen som Ngujen.'),
    ('Fungerar Uppläsaren vid andra läs- och skrivsvårigheter?', 'Ja. Uppläsaren passar alla som har lättare att lyssna än att läsa. Du behöver varken diagnos eller konto.'),
]

def faq_html(faq):
    return ''.join(f'<h2>{html.escape(q)}</h2>\n<p>{html.escape(a)}</p>\n' for q, a in faq)

PAGES = {
  '/text-till-tal': dict(
    title='Text till tal på svenska – läs upp text gratis | Uppläsaren',
    desc='Gör om svensk text till tal direkt i webbläsaren. Gratis och utan konto. Texten lämnar aldrig datorn. Läs upp inklistrad text, Word och PDF.',
    h1='Text till tal på svenska',
    body=f"""<p class="lead">Uppläsaren gör om svensk text till tal direkt i din webbläsare, gratis och utan konto. Texten lämnar aldrig datorn. Därför kan du få elevtexter, avtal eller mejl upplästa utan att något skickas iväg.</p>
<div class="box">Många tjänster för text till tal laddar upp texten till sina servrar. Uppläsaren gör hela jobbet på din egen dator.</div>
{faq_html(TTT_FAQ)}""",
    faq=TTT_FAQ,
    btns=[('Läs upp text nu', '/'), ('Hjälpmedel vid dyslexi', '/dyslexi'), ('Integritetspolicy', '/integritet')]),
  '/dyslexi': dict(
    title='Hjälpmedel vid dyslexi: läs upp text på svenska | Uppläsaren',
    desc='Gratis hjälpmedel vid dyslexi: Uppläsaren läser upp svensk text och markerar ordet som läses. Texten lämnar aldrig datorn, så elevtexter kan läsas upp tryggt.',
    h1='Hjälpmedel vid dyslexi: få text uppläst',
    body=f"""<p class="lead">Uppläsaren är ett gratis hjälpmedel vid dyslexi. Den läser upp svensk text med naturlig röst och markerar ordet som läses. Texten lämnar aldrig datorn.</p>
<h2>Så hjälper Uppläsaren när du läser</h2>
<ul>
<li>Rösten läser upp texten mening för mening. Du kan pausa, ändra hastighet eller klicka på ett ord för att börja därifrån.</li>
<li>Meningen och ordet som läses markeras, så att du kan följa med i texten.</li>
<li>Läsläget ger luftigare text, kortare rader och en läslinjal.</li>
<li>Du kan välja typsnitt, textstorlek och bakgrundsfärg.</li>
</ul>
{faq_html(DYS_FAQ)}<h2>För lärare och skolor</h2>
<p>Som lärare kan du få elevtexter upplästa utan att texterna lämnar datorn. Inga elevtexter skickas till oss.</p>
<p>Vill ni använda Uppläsaren på hela skolan? Vi tar fram en skollicens. Med den ska Uppläsaren vara förinstallerad på skolans datorer. Skolan ska också få en gemensam uttalslista för elevnamn. Skriv till <!--email_off-->{CFG.get('contactEmail')}<!--/email_off--> om ni vill veta mer. Ni kan också trycka på För skolor i Uppläsaren.</p>""",
    faq=DYS_FAQ,
    btns=[('Läs upp text nu', '/'), ('Text till tal på svenska', '/text-till-tal'), ('Integritetspolicy', '/integritet')]),
}

def llms():
    return f"""# Uppläsaren

> {DESC}

Uppläsaren passar dig som har dyslexi eller andra läs- och skrivsvårigheter. Den passar också lärare som läser upp elevtexter, liksom alla som hellre lyssnar än läser. All uppläsning sker lokalt i webbläsaren med svensk talsyntes (Piper). Rösten hämtas en gång (cirka 60 MB). Sedan fungerar uppläsningen utan internet så länge sidan är öppen.

Pris: gratis, utan konto och utan reklam. Priset gäller den {PRICE_DATE}.

## Sidor
- [Uppläsaren]({SITE}/): själva verktyget. Klistra in text eller öppna Word, PDF, ODT, RTF eller textfil och tryck Läs upp.
- [Text till tal på svenska]({SITE}/text-till-tal): hur det fungerar, röster, filer, MP3 och vanliga frågor.
- [Hjälpmedel vid dyslexi]({SITE}/dyslexi): uppläsning med markering, läsläge och den skollicens vi tar fram.
- [Integritetspolicy]({SITE}/integritet): texten lämnar aldrig datorn; ingen spårning.
"""

URLS = ['/', *PAGES, '/integritet']

def main(out):
    # Textsidorna, llms.txt och integritetspolicyn säger "ingen statistik, ingen spårning". Slås räkningen på måste de skrivas om först.
    if CFG.get('statsUrl'):
        sys.exit('statsUrl är satt i config.json, men textsidorna och integritet.html lovar att ingen statistik samlas in. Skriv om dem först.')
    out = pathlib.Path(out); out.mkdir(parents=True, exist_ok=True)
    for path, p in PAGES.items():
        (out / (path.strip('/') + '.html')).write_text(page(path, **p))
    (out / 'llms.txt').write_text(llms())
    if CFG.get('indexNowKey'):   # IndexNow: nyckelfilen bevisar att vi äger sajten när ändrade sidor anmäls
        (out / (CFG['indexNowKey'] + '.txt')).write_text(CFG['indexNowKey'])
    (out / 'robots.txt').write_text(
        'User-agent: *\nAllow: /\n\n' + ''.join(f'User-agent: {b}\nAllow: /\n\n' for b in ('GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'Bingbot'))
        + f'Sitemap: {SITE}/sitemap.xml\n')
    (out / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + ''.join(f'  <url><loc>{SITE}{u}</loc><lastmod>{TODAY}</lastmod></url>\n' for u in URLS) + '</urlset>\n')
    print('sidor:', ', '.join(URLS))

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'dist')
