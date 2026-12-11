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
            f'<meta property="og:url" content="{SITE}/">\n<meta property="og:type" content="website">\n<meta property="og:locale" content="sv_SE">\n<meta property="og:image" content="{SITE}/img/upplasaren.jpg">\n'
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
.brand{display:inline-flex;align-items:center;gap:8px;font-size:20px;color:#1F2937}
.brand svg{width:22px;height:22px;fill:none;stroke:#2563EB;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.shot{display:block;width:100%;height:auto;border-radius:12px;border:1px solid #E7E2D6;margin:18px 0 6px}
.shotcap{font-size:15px;color:#4B5563;margin:0 0 10px}
@media (max-width:600px){main{margin:0;border-radius:0;padding:20px 18px 30px}h1{font-size:27px}}"""

REDIRECT = "<script>(function(){var h=location.hostname;if(h==='www.upplasaren.se'||h==='xn--upplsaren-y2a.se'||h==='www.xn--upplsaren-y2a.se')location.replace('https://upplasaren.se'+location.pathname+location.search+location.hash);})();</script>"

def page(path, title, desc, h1, body, faq=None, btns=(), shot=None):
    url = SITE + path
    web = {'@type': 'WebPage', '@id': url + '#page', 'url': url, 'name': title, 'description': desc, 'inLanguage': 'sv',
           'isPartOf': {'@type': 'WebSite', '@id': SITE + '/#site', 'url': SITE + '/', 'name': 'Uppläsaren'}, 'about': {'@id': SITE + '/#app'}, 'dateModified': TODAY}
    graph = [ORG, APP, web]
    if faq:
        graph.append({'@type': 'FAQPage', '@id': url + '#faq', 'isPartOf': {'@id': url + '#page'}, 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in faq]})
    i = body.find('</p>') + 4   # skärmbild av verktyget direkt efter ingressen
    img, alt, cap = shot or ('upplasaren.jpg', 'Uppläsaren läser upp en text. Ordet som läses är markerat i gult och meningen i blått.', 'Så ser Uppläsaren ut när den läser upp.')
    body = body[:i] + f'\n<img class="shot" src="/img/{img}" width="1200" height="351" alt="{html.escape(alt)}">\n<p class="shotcap">{html.escape(cap)}</p>' + body[i:]
    b = ''.join(f'<a class="btn{" primary" if i == 0 else ""}" href="{h}">{html.escape(t)}</a>' for i, (t, h) in enumerate(btns))
    return f"""<!doctype html>
<html lang="sv">
<head>
<meta charset="utf-8">
{REDIRECT}
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'">
<title>{html.escape(title)}</title>
<meta name="description" content="{html.escape(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:title" content="{html.escape(title)}">
<meta property="og:description" content="{html.escape(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:type" content="website">
<meta property="og:locale" content="sv_SE">
<meta property="og:image" content="{SITE}/img/{img}">
<script type="application/ld+json">{jsonld(graph)}</script>
<style>{CSS}</style>
</head>
<body>
<main>
<div class="top"><span class="brand"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>Uppläsaren</span><a class="btn primary" href="/">Öppna Uppläsaren</a></div>
<h1>{html.escape(h1)}</h1>
{body}
<div class="btns">{b}</div>
<p class="muted">Uppläsaren är gratis. Sidan uppdaterades den {TODAY_SV}.</p>
</main>
</body>
</html>
"""

TTT_FAQ = [
    ('Hur får jag en text uppläst på svenska?', 'Öppna upplasaren.se, klistra in texten eller öppna en fil och tryck på Läs upp. Ordet som läses markeras i texten.'),
    ('Är Uppläsaren gratis?', f'Ja. Uppläsaren är gratis, utan konto och utan reklam. Priset gäller den {PRICE_DATE}.'),
    ('Skickas texten till en server?', 'Nej. All uppläsning sker i din webbläsare. Från webbplatsen hämtas bara röstfilen, listan över röster och bildläsaren om du läser text i en bild. Inget av det innehåller text från dig.'),
    ('Fungerar det utan internet?', 'Ja, när rösten är hämtad och sidan är öppen. Första gången hämtas rösten (cirka 60 MB). Sedan kan du stänga av internet och fortsätta läsa upp. För att öppna sidan igen behöver du internet.'),
    ('Kan jag få en PDF eller ett Word-dokument uppläst?', 'Ja. Uppläsaren öppnar Word (.docx), PDF, OpenDocument (.odt), RTF och vanliga textfiler. Text i en bild, en skärmbild eller en inskannad PDF kan också läsas upp.'),
    ('Kan jag spara uppläsningen som ljudfil?', 'Ja. Knappen Spara som ljud gör en MP3-fil av hela texten. Den kan du lyssna på i telefonen.'),
    ('Vilka röster finns?', 'Det finns två svenska röster: NST och Alma. Du väljer röst och hastighet i verktygsfältet. Rösterna är AI-röster från det fria projektet Piper.'),
    ('Klarar rösten förkortningar och engelska ord?', 'Ja, de vanliga. Uppläsaren läser ut förkortningar, mått och klockslag som ord. Några exempel: 2 dl, 1 msk, t.ex., kl. 8.15. Engelska ord som mail, Teams och YouTube uttalas som de brukar sägas på svenska.'),
]
DYS_FAQ = [
    ('Vilket hjälpmedel kan läsa upp text vid dyslexi?', 'Uppläsaren är en talsyntes som läser upp svensk text med naturlig röst och markerar ordet som läses. Den är gratis, kräver inget konto och körs direkt i webbläsaren.'),
    ('Kan elevtexter läsas upp utan att de skickas iväg?', 'Ja. Texten läses upp i din webbläsare och lämnar aldrig datorn. Därför passar Uppläsaren för elevtexter och andra känsliga texter.'),
    ('Kan texten göras lättare att läsa?', 'Ja. I läsläget väljer du luftigare text, kortare rader, läslinjal och bakgrundsfärg. Typsnitt och textstorlek byter du i verktygsfältet.'),
    ('Kan jag rätta uttalet av namn?', 'Ja. I den egna uttalslistan skriver du ordet och hur det ska låta, till exempel Nguyen som Ngujen.'),
    ('Fungerar Uppläsaren vid andra läs- och skrivsvårigheter?', 'Ja. Uppläsaren passar alla som har lättare att lyssna än att läsa. Du behöver varken diagnos eller konto.'),    ('Kostar Uppläsaren något?', f'Nej. Uppläsaren är gratis, utan konto och utan reklam. Priset gäller den {PRICE_DATE}.'),
]

TAL_FAQ = [
    ('Vad är skillnaden mellan talsyntes och text till tal?', 'Det finns ingen skillnad. Text till tal är ett annat ord för talsyntes, och på engelska heter det text to speech (TTS).'),
    ('Är talsyntes samma sak som en talbok?', 'Nej. En talbok är inläst av en människa i förväg. Talsyntes läser upp vilken text som helst direkt, med en datorröst.'),
    ('Kan talsyntes uttala ord fel?', 'Ja, särskilt namn, ortnamn och ovanliga ord. I Uppläsaren kan du rätta uttalet i en egen uttalslista.'),
    ('Finns det gratis talsyntes på svenska?', 'Ja. Uppläsaren är gratis och kräver inget konto. Många datorer, surfplattor och telefoner har också inbyggd uppläsning.'),
    ('Fungerar talsyntes utan internet?', 'I Uppläsaren, ja. Rösten hämtas en gång (cirka 60 MB). Sedan fungerar uppläsningen utan internet så länge sidan är öppen. För att öppna sidan igen behöver du internet.'),
]
EA_FAQ = [
    ('Vad är extra anpassningar?', 'Extra anpassningar är stöd som skolan ger inom den vanliga undervisningen när en elev riskerar att inte nå de kunskaper som minst krävs. Det står i skollagen, 3 kapitlet 5 paragrafen.'),
    ('Behövs en diagnos för extra anpassningar?', 'Nej. Enligt Skolverket är det elevens behov som avgör, inte en diagnos. Det behövs inte heller något formellt beslut.'),
    ('Är talsyntes en extra anpassning?', 'Det kan vara det. Skolverkets lärportal nämner digital teknik med anpassade programvaror bland exemplen på extra anpassningar. Talsyntes är ett exempel på sådan programvara.'),
    ('Vad är kompensatoriska hjälpmedel?', 'Kompensatoriska hjälpmedel är verktyg som tar över en del av det som är svårt, så att eleven kan lägga kraften på innehållet. Talsyntes och rättstavning är två exempel.'),
    ('Kostar Uppläsaren något för skolan?', f'Nej, webbversionen är gratis och kräver inget konto. Priset gäller den {PRICE_DATE}. Vi tar också fram en skollicens.'),
]
AI_FAQ = [
    ('Kan jag göra en ljudfil av en text gratis?', 'Ja. Klistra in texten i Uppläsaren och tryck på Spara som ljud. Du får en MP3-fil med hela texten.'),
    ('Laddas texten upp någonstans?', 'Nej. Rösten körs i din webbläsare, både när texten läses upp och när ljudfilen görs. Texten lämnar aldrig datorn.'),
    ('Vilka röster finns?', 'Det finns två svenska röster: NST och Alma. Båda är AI-röster som körs med det fria projektet Piper. NST har licensen CC0 och Alma CC BY 4.0.'),
    ('Kan jag välja hastighet?', 'Ja. Du väljer hastighet i verktygsfältet innan du sparar. Ljudfilen får samma hastighet.'),
    ('Kan rösten låta som en viss person?', 'Nej. Uppläsaren har två färdiga röster och kan inte härma en röst. För det behövs en tjänst som klonar röster.'),
]
IMG_FAQ = [
    ('Hur gör jag om en bild till text?', 'Ta en skärmbild eller öppna bilden i Uppläsaren. Texten i bilden läses in i rutan. Där kan du läsa upp den, rätta den eller kopiera den.'),
    ('Hur kopierar jag text från en bild?', 'Klistra in bilden i Uppläsaren. Texten hamnar i rutan. Markera den och kopiera med Ctrl + C.'),
    ('Blir texten alltid rätt?', 'Nej. Suddiga bilder, små bokstäver och sneda foton kan ge fel. Läs igenom texten och rätta den i rutan innan du använder den.'),
    ('Kan jag få text från en inskannad PDF?', 'Ja. Öppna PDF:en med Öppna fil. Sidor som bara är bilder läses med bildläsaren, upp till 40 sidor per fil.'),
    ('Vad är OCR?', 'OCR betyder optisk teckenläsning. Ett program känner igen bokstäverna i en bild, så att du får vanlig text.'),
    ('Laddas bilden upp till en server?', 'Nej. Texten läses ut ur bilden i din webbläsare. Bilden lämnar aldrig datorn. Första gången hämtas bildläsaren från upplasaren.se (cirka 6,5 MB). Den innehåller ingenting från dig.'),
    ('Vilka bilder fungerar?', 'Skärmbilder, foton av tryckt text och inskannade PDF:er. Bildfiler kan vara PNG, JPG, WebP, BMP eller GIF. Bäst blir det med rak text i bra ljus.'),
    ('Kan handskriven text läsas upp?', 'Nej. Bildläsaren klarar tryckt text men inte handskrift.'),
    ('Kostar det något?', f'Nej. Uppläsaren är gratis, utan konto och utan reklam. Priset gäller den {PRICE_DATE}.'),
    ('Vilken teknik används?', 'Bildläsaren är Tesseract, ett fritt program för textigenkänning (OCR) med en svensk modell. Det körs i webbläsaren.'),
]
PDF_FAQ = [
    ('Hur får jag en PDF uppläst?', 'Öppna upplasaren.se, tryck på Öppna fil och välj PDF:en. Tryck sedan på Läs upp. Ordet som läses markeras i texten.'),
    ('Laddas PDF:en upp till en server?', 'Nej. Filen öppnas i din webbläsare och lämnar aldrig datorn.'),
    ('Kan en inskannad PDF läsas upp?', 'Ja. Sidor som bara är bilder läses med bildläsaren, upp till 40 sidor per fil. Det tar några sekunder per sida, och filen lämnar aldrig datorn. Handskrift går inte att läsa.'),
    ('Fungerar lösenordsskyddade PDF:er?', 'Nej. Spara en kopia utan lösenord och öppna den i stället.'),
    ('Vilka andra filer kan läsas upp?', 'Word (.docx), OpenDocument (.odt), RTF och vanliga textfiler. Du kan också klistra in text eller en skärmbild.'),
]


# ---------- jämförelse: talsyntes i skolan ----------
# Varje uppgift om ett annat program har källa och datum. Efter 75 dagar varnar bygget, efter 90 dagar döljs tabellen av sig själv på sidan.
CMP_CHECKED = '2026-12-10'
CMP = [
  dict(id='upp', name='Uppläsaren', chip='Texten lämnar aldrig datorn',
       priv='Gratis, utan konto', school='Webbversionen är gratis. En skollicens med förinstallation är på väg.', plat='Webbläsaren (Chrome, Edge), även på Chromebook',
       lang='Svenska (två röster)', write='Nej', img='Ja, även inskannade PDF:er',
       where='I webbläsaren på din dator. Fungerar utan internet när rösten är hämtad.',
       more='Rösten hämtas en gång (cirka 60 MB). Läser inte upp direkt i Word eller på webbsidor. Ett tillägg för Chrome är på väg. Ingen mobilapp.', url='/', src=[]),
  dict(id='tt', name='TorTalk', chip='Öppna priser för privatpersoner',
       priv='69 kr/mån för Windows eller Mac (upp till tre enheter). 29 kr/mån för mobilapparna.', school='Skola eller företag: pris efter organisationens storlek. På jobbet 950 kr per år och enhet, eller offert.',
       plat='Windows, Mac, iPhone, iPad, Android', lang='60 röster på 20 språk', write='Framgår inte av sajten', img='Ja',
       where='Framgår inte av sajten',
       more='Ingen bindningstid. Första månaden på dator kostar 9 kr.',
       url='https://tortalk.se/', src=[('Högskolan i Borås', 'https://www.hb.se/en/student/support/it-office/software/tortalk/')]),
  dict(id='cr', name='ClaroRead', chip='Gratis för studenter på flera lärosäten',
       priv='Inget pris på leverantörens svenska sajt', school='Kontakta leverantören för pris',
       plat='Windows, Mac', lang='Framgår inte av sajten', write='Finns i en version med stavning', img='Ja, i ClaroRead Plus: gör tryckta dokument och bild-PDF:er uppläsbara',
       where='Installerade röster fungerar utan internet. Onlineröster kräver internet.',
       more='Leverantören säljer också LexiFlow, ett verktygsfält för läsning och skrivning.',
       url='https://www.everway.com/sv-se/kundsupport/ladda-ner-claro/', src=[('ClaroReads support om internet', 'https://support.texthelp.com/help/pdfexport/id/631f05792b049d45701deb51'), ('leverantörens webbutik (LexiFlow)', 'https://shop.oribi.se/produkter/lexiflow/'), ('Karlstads universitet', 'https://www.kau.se/en/library/writing-referencing/writing-support/writing-support/claroread-plus'), ('Stockholms universitet', 'https://www.su.se/utbildning/it-for-studenter/licenser-och-program/claroread')]),
  dict(id='aw', name='AppWriter', chip='Tillägg för Chrome och Edge',
       priv='Inget pris hittat', school='Licens via skolan, till exempel i Eskilstuna kommun',
       plat='Tillägg för Chrome, Edge, Word och Outlook. iPhone, iPad', lang='Framgår inte av sajten', write='Ordförslag, tal till text', img='Ja',
       where='Framgår inte. Tillägget uppger i Chrome Web Store att det hanterar personuppgifter och användaraktivitet.',
       more='Appen kräver inloggning.',
       url='https://chromewebstore.google.com/detail/appwriter-cloud/lokadhdaghfjbmailhhenifjejpokche', src=[('App Store', 'https://apps.apple.com/se/app/appwriter/id557545530'), ('Eskilstuna kommun', 'https://eskilstuna.se/download/18.4d515a0c188bd8b933b1e863/1712905595271/AppWriter%20talsyntes.pdf')]),
  dict(id='iw', name='IntoWords', chip='Fungerar offline i Windows och Mac',
       priv='Offert via beställningsformulär', school='Offert via beställningsformulär',
       plat='Windows, Mac, Chrome- och Edge-tillägg, iPhone, iPad, Android', lang='Framgår inte av sajten', write='Stöd för att skriva och stava', img='Framgår inte av produktsidan',
       where='Programmen för Windows och Mac fungerar offline. Tillägget för Chrome och Edge är molnbaserat.',
       more='',
       url='https://www.vitec-mv.com/se/program/intowords/', src=[('Beställ', 'https://www.vitec-mv.com/se/bestaell/')]),
]

def cmp_html():
    rows = []
    for c in CMP:
        e = html.escape
        src = ''.join(f'<a class="btn small" href="{e(u)}" rel="nofollow noopener">Källa: {e(t)}</a>' for t, u in c['src'])
        go = '<a class="btn small primary" href="/">Öppna Uppläsaren</a>' if c['id'] == 'upp' else f'<a class="btn small" href="{e(c["url"])}" rel="nofollow noopener">Till {e(c["name"])}</a>'
        rows.append(f"""<article class="pc{' me' if c['id'] == 'upp' else ''}">
<div class="ph"><div><h3>{e(c['name'])}</h3><span class="hl">{e(c['chip'])}</span></div></div>
<dl>
<dt>Pris för privatpersoner</dt><dd>{e(c['priv'])}</dd>
<dt>Skola och arbetsplats</dt><dd>{e(c['school'])}</dd>
<dt>Fungerar på</dt><dd>{e(c['plat'])}</dd>
<dt>Språk</dt><dd>{e(c['lang'])}</dd>
<dt>Skrivstöd</dt><dd>{e(c['write'])}</dd>
<dt>Läser text i bilder</dt><dd>{e(c['img'])}</dd>
<dt>Var läses texten upp?</dt><dd>{e(c['where'])}</dd>
{f"<dt>Övrigt</dt><dd>{e(c['more'])}</dd>" if c['more'] else ''}
</dl>
<div class="pb">{go}{src}</div>
</article>""")
    y, m, d = (int(x) for x in CMP_CHECKED.split('-'))
    checked_sv = f'{d} {MONTHS_SV[m - 1]} {y}'
    return f"""<style>
.cmpl{{display:grid;gap:14px;margin:14px 0}}
[hidden]{{display:none!important}}
.pc{{border:1px solid #E7E2D6;border-radius:14px;padding:16px 18px}}
.pc.me{{border:2px solid #2563EB}}
.ph{{display:flex;gap:12px;align-items:flex-start}}
.av{{flex:none;width:42px;height:42px;border-radius:10px;background:#1F2937;color:#fff;display:grid;place-items:center;font-weight:700;font-size:15px}}
.pc.me .av{{background:#2563EB}}
.pc h3{{margin:0;font-size:20px;line-height:1.25}}
.who{{display:block;font-size:14px;color:#4B5563}}
.hl{{display:inline-flex;align-items:center;gap:6px;margin-top:6px;padding:1px 10px 1px 8px;border:1px solid #D6D3CB;border-radius:999px;font-size:14px}}
.hl::before{{content:"";width:7px;height:7px;border-radius:50%;background:#2563EB}}
.pc dl{{display:grid;grid-template-columns:190px 1fr;gap:6px 14px;margin:14px 0 4px}}
.pc dt{{color:#4B5563;font-size:15px}}.pc dd{{margin:0;font-size:16px}}
.pb{{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}}
.btn.small{{padding:7px 12px;font-size:15px}}
@media (max-width:600px){{.pc dl{{grid-template-columns:1fr;gap:0}}.pc dd{{margin:0 0 8px}}}}
</style>
<div id="cmpl" class="cmpl">{''.join(rows)}</div>
<div class="btns"><a class="btn primary" href="/">Prova Uppläsaren gratis</a></div>
<p class="muted" id="cmpChecked">Uppgifterna om de andra programmen kontrollerades hos leverantörerna, i appbutikerna och hos lärosätena den {checked_sv}. Priser ändras, så kontrollera alltid hos leverantören innan du köper.</p>
<script>document.addEventListener('DOMContentLoaded',function(){{var d=(Date.now()-Date.parse('{CMP_CHECKED}'))/864e5;if(d>90){{var w=document.getElementById('cmpWarn');w.hidden=false;}}}});</script>"""

CMP_FAQ = [
    ('Vad kostar TorTalk?', 'TorTalk kostar 69 kronor i månaden för Windows eller Mac, upp till tre enheter. Mobilapparna kostar 29 kronor i månaden. På jobbet kostar en licens 950 kronor per år och enhet. Skolor och företag får pris efter organisationens storlek.'),
    ('Är TorTalk gratis?', 'Nej. Första månaden på dator kostar 9 kronor, sedan 69 kronor i månaden. Studenter kan ofta få programmet gratis via sitt lärosäte.'),
    ('Finns det ett gratis alternativ till TorTalk?', 'Ja. Uppläsaren är gratis och läser upp svensk text i webbläsaren. Den har bara svenska röster och ingen mobilapp. Word, Edge, Chromebook och iPad har också inbyggd uppläsning.'),
    ('Vad kostar ClaroRead, AppWriter och IntoWords?', 'Vi hittade inget pris för något av dem. IntoWords ger pris i en offert, även till privatpersoner. Leverantören bakom ClaroRead säljer verktygsfältet LexiFlow till privatpersoner för 2 118,75 kronor per år inklusive moms.'),
    ('Vilken talsyntes fungerar på Chromebook?', 'Uppläsaren fungerar i webbläsaren på Chromebook. AppWriter och IntoWords finns som tillägg för Chrome.'),
    ('Kan jag få TorTalk eller ClaroRead gratis som student?', 'Det kan du på flera lärosäten. Högskolan i Borås ger studenter båda programmen för egen dator. Stockholms universitet ger ClaroRead. Fråga på ditt lärosäte.'),
    ('Är Stava Rex en talsyntes?', 'Nej. Stava Rex är ett stavningsprogram, ingen talsyntes. Samma leverantör säljer i sin webbutik också SkrivaText, ett program för stavning och grammatik, till privatpersoner för 2 118,75 kronor per år.'),
    ('Vilket program passar bäst för skolan?', 'Har skolan redan en licens för något av programmen är det oftast enklast att använda den. Behöver eleven ordförslag passar AppWriter bättre än Uppläsaren. Behöver eleven stavningsstöd finns ClaroRead med stavning eller IntoWords. Uppläsaren passar när texten inte får lämna datorn eller när du vill börja utan kostnad.'),
]

MONTHS_SV = ['januari','februari','mars','april','maj','juni','juli','augusti','september','oktober','november','december']

def faq_html(faq):
    return ''.join(f'<h2>{html.escape(q)}</h2>\n<p>{html.escape(a)}</p>\n' for q, a in faq)

PAGES = {
  '/text-till-tal': dict(
    title='Text till tal på svenska – gratis uppläsning av text | Uppläsaren',
    desc='Uppläsning av text på svenska direkt i webbläsaren. Gratis och utan konto. Texten lämnar aldrig datorn. Läs upp inklistrad text, Word, PDF och bilder.',
    h1='Text till tal på svenska: uppläsning av text',
    body=f"""<p class="lead">Uppläsaren gör om svensk text till tal direkt i din webbläsare, gratis och utan konto. Texten lämnar aldrig datorn. Därför kan du få elevtexter, avtal eller mejl upplästa utan att något skickas iväg.</p>
<div class="box">Tjänster för text till tal på nätet skickar ofta texten till en server. Uppläsaren gör hela jobbet på din egen dator.</div>
{faq_html(TTT_FAQ)}""",
    faq=TTT_FAQ,
    btns=[('Läs upp text nu', '/'), ('Talsyntes på svenska', '/talsyntes'), ('Läs upp PDF', '/las-upp-pdf'), ('Bild till text', '/text-fran-bild'), ('Gör ljudfil av text', '/ai-rost'), ('Hjälpmedel vid dyslexi', '/dyslexi'), ('Integritetspolicy', '/integritet'), ('TorTalk, ClaroRead, AppWriter, IntoWords jämförda', '/talsyntes-jamforelse')]),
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
<li>Text i en bild eller skärmbild kan läsas in och läsas upp.</li>
</ul>
{faq_html(DYS_FAQ)}<h2>För lärare och skolor</h2>
<p>Som lärare kan du få elevtexter upplästa utan att texterna lämnar datorn. Inga elevtexter skickas till oss.</p>
<p>Vill ni använda Uppläsaren på hela skolan? Vi tar fram en skollicens. Med den ska Uppläsaren vara förinstallerad på skolans datorer. Skolan ska också få en gemensam uttalslista för elevnamn. Skriv till <!--email_off-->{CFG.get('contactEmail')}<!--/email_off--> om ni vill veta mer. Ni kan också trycka på För skolor i Uppläsaren.</p>""",
    faq=DYS_FAQ,
    btns=[('Läs upp text nu', '/'), ('Text till tal på svenska', '/text-till-tal'), ('Extra anpassningar i skolan', '/extra-anpassningar'), ('Talsyntes på svenska', '/talsyntes'), ('Integritetspolicy', '/integritet'), ('Bild till text', '/text-fran-bild'), ('TorTalk, ClaroRead, AppWriter, IntoWords jämförda', '/talsyntes-jamforelse')]),
  '/talsyntes': dict(
    title='Talsyntes på svenska: så fungerar det | Uppläsaren',
    desc='Talsyntes gör om skriven text till tal. Så fungerar svensk talsyntes, var den finns och hur du provar den gratis i webbläsaren utan att texten lämnar datorn.',
    h1='Talsyntes på svenska',
    body=f"""<p class="lead">Talsyntes är teknik som gör om skriven text till tal. Med Uppläsaren provar du svensk talsyntes gratis i webbläsaren, och texten lämnar aldrig datorn.</p>
<h2>Så fungerar talsyntes</h2>
<ol>
<li>Texten förbereds för uppläsning. Förkortningar, mått och klockslag skrivs ut som ord.</li>
<li>Varje ord görs om till språkljud med hjälp av uttalsregler och en ordlista.</li>
<li>En AI-röst gör om språkljuden till tal.</li>
</ol>
<p>I Uppläsaren sker alla tre stegen i din webbläsare, i Chrome eller Edge. Rösterna körs med det fria projektet Piper.</p>
<h2>Var finns talsyntes?</h2>
<p>Många datorer, surfplattor och telefoner har inbyggd uppläsning. Det finns också tjänster på nätet, och de skickar ofta texten till en server. Uppläsaren gör det inte. Därför passar den för texter som inte ska lämna datorn, som elevtexter eller avtal.</p>
<div class="box">Uppläsaren markerar ordet som läses, har läsläge med läslinjal och kan spara uppläsningen som ljudfil.</div>
{faq_html(TAL_FAQ)}""",
    faq=TAL_FAQ,
    btns=[('Prova talsyntes nu', '/'), ('Text till tal på svenska', '/text-till-tal'), ('Gör ljudfil av text', '/ai-rost'), ('Läs upp PDF', '/las-upp-pdf'), ('Extra anpassningar i skolan', '/extra-anpassningar'), ('TorTalk, ClaroRead, AppWriter, IntoWords jämförda', '/talsyntes-jamforelse')]),
  '/extra-anpassningar': dict(
    title='Extra anpassningar: talsyntes i skolan | Uppläsaren',
    desc='Uppläsning med talsyntes kan användas som extra anpassning i skolan. Uppläsaren är gratis, utan konto, och texten lämnar aldrig datorn.',
    h1='Extra anpassningar: talsyntes som stöd i skolan',
    body=f"""<p class="lead">Uppläsning med talsyntes kan vara en extra anpassning för elever som har svårt att läsa. Uppläsaren är gratis, kräver inget konto och läser upp texten utan att den lämnar datorn.</p>
<h2>Vad säger skollagen?</h2>
<p>Enligt skollagen (3 kap. 5 §) ska en elev skyndsamt få stöd i form av extra anpassningar om eleven riskerar att inte nå de kunskaper som minst krävs. Lagen kallar det betygskriterier eller kriterier för bedömning av kunskaper. Stödet ges inom den vanliga undervisningen.</p>
<p>Enligt Skolverket krävs varken diagnos eller formellt beslut. Räcker inte de extra anpassningarna ska det anmälas till rektorn. Rektorn ska då se till att elevens behov av särskilt stöd utreds.</p>
<p>Skolverkets lärportal nämner digital teknik med anpassade programvaror bland exemplen på extra anpassningar. Talsyntes är ett exempel på sådan programvara. Uppläsaren är inte granskad eller rekommenderad av Skolverket. Det är skolan som avgör vilket stöd en elev behöver.</p>
<p class="muted">Skollagen ändras den 1 juli 2028. Då tas begreppet extra anpassningar bort. I stället kommer stöd enligt 3 kap. 2 § och ny stödundervisning (3 kap. 5 a §). Den här sidan beskriver reglerna som gäller fram till dess.</p>
<h2>Så kan Uppläsaren användas</h2>
<ul>
<li>Eleven lyssnar på instruktioner, läromedelstexter och egna texter.</li>
<li>Ordet som läses markeras, så att eleven kan följa med i texten.</li>
<li>Läsläget ger luftigare text, kortare rader och en läslinjal.</li>
<li>Läraren kan lyssna på elevtexter vid bedömning, utan att texterna lämnar datorn.</li>
</ul>
<div class="box">Uppläsaren fungerar i webbläsaren, i Chrome eller Edge. Vi har provat webbversionen på Chromebook. Inget behöver installeras, men rösten hämtas en gång (cirka 60 MB).</div>
{faq_html(EA_FAQ)}<h2>För skolor</h2>
<p>Vill ni använda Uppläsaren på hela skolan? Vi tar fram en skollicens. Skriv till <!--email_off-->{CFG.get('contactEmail')}<!--/email_off--> om ni vill veta mer.</p>
<h2>Källor</h2>
<p class="muted">Skollagen (2010:800) 3 kap. 5 och 7 §§. Skolverket: Kommentarer till Skolverkets allmänna råd om arbete med extra anpassningar, särskilt stöd och åtgärdsprogram (2022). Skolverket: Introduktion till modul NPF och tillgänglig utbildning (2024). Skolverkets lärportal: Extra anpassningar i matematikundervisningen (2019).</p>
<div class="btns"><a class="btn" href="https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/skollag-2010800_sfs-2010-800/">Skollagen</a><a class="btn" href="https://www.skolverket.se/download/18.66960151804bed21fd2c46/1656325658474/pdf10021.pdf">Skolverkets kommentarer (2022)</a><a class="btn" href="https://skolverket.se/download/18.3843b3d6190098a6c74af/1718195803945/Introduktion%20till%20modul%20NPF%20och%20tillg%C3%A4nglig%20utbildning.pdf">Skolverket om NPF (2024)</a><a class="btn" href="https://larportalen.skolverket.se/api/resource/P03WCPLAR120546">Skolverkets lärportal (2019)</a></div>""",
    faq=EA_FAQ,
    btns=[('Läs upp text nu', '/'), ('Hjälpmedel vid dyslexi', '/dyslexi'), ('Talsyntes på svenska', '/talsyntes'), ('TorTalk, ClaroRead, AppWriter, IntoWords jämförda', '/talsyntes-jamforelse')]),
  '/ai-rost': dict(
    title='Svensk AI-röst gratis – gör en ljudfil av text | Uppläsaren',
    desc='Gör om svensk text till en MP3-fil med AI-röst, gratis och utan konto. Rösten körs i webbläsaren, så texten laddas aldrig upp.',
    h1='Svensk AI-röst gratis',
    body=f"""<p class="lead">Uppläsaren läser upp svensk text med en AI-röst och kan spara uppläsningen som MP3-fil. Det är gratis och kräver inget konto. Texten laddas aldrig upp.</p>
<h2>Så gör du en ljudfil av text</h2>
<ol>
<li>Öppna Uppläsaren i Chrome eller Edge. Klistra in texten, eller öppna en Word- eller PDF-fil.</li>
<li>Välj röst och hastighet i verktygsfältet.</li>
<li>Tryck på Spara som ljud. Du får en MP3-fil (64 kbit/s, mono) med hela texten.</li>
</ol>
<h2>Vad Uppläsaren passar till</h2>
<p>Uppläsaren är gjord för att läsa upp text tydligt, till exempel läromedel, artiklar eller egna texter att lyssna på i telefonen. Behöver du många olika röster, känslolägen eller en klonad röst passar en annan tjänst bättre.</p>
{faq_html(AI_FAQ)}""",
    faq=AI_FAQ,
    btns=[('Gör en ljudfil nu', '/'), ('Text till tal på svenska', '/text-till-tal'), ('Talsyntes på svenska', '/talsyntes'), ('Läs upp PDF', '/las-upp-pdf')]),
  '/las-upp-pdf': dict(
    title='Läs upp PDF på svenska – gratis i webbläsaren | Uppläsaren',
    desc='Få en PDF uppläst på svenska direkt i webbläsaren. Gratis och utan konto. Filen laddas aldrig upp. Fungerar även med Word, ODT och RTF.',
    h1='Läs upp PDF på svenska',
    body=f"""<p class="lead">Öppna PDF-filen i Uppläsaren och tryck på Läs upp. Texten läses upp på svenska i webbläsaren, gratis, och filen laddas aldrig upp.</p>
<h2>Så läser du upp en PDF</h2>
<ol>
<li>Öppna Uppläsaren i Chrome eller Edge och tryck på Öppna fil.</li>
<li>Välj PDF:en. Texten hämtas ur filen och visas i Uppläsaren.</li>
<li>Tryck på Läs upp. Ordet som läses markeras, och du kan trycka på ett ord för att börja därifrån.</li>
</ol>
<p>Ord som är avstavade vid radslut sätts ihop igen, så att de läses som hela ord. Är texten uppdelad i spalter eller tabeller kan ordningen ibland bli fel. Är PDF:en inskannad läses sidorna med bildläsaren.</p>
{faq_html(PDF_FAQ)}""",
    faq=PDF_FAQ,
    btns=[('Öppna en PDF nu', '/'), ('Bild till text', '/text-fran-bild'), ('Text till tal på svenska', '/text-till-tal'), ('Gör ljudfil av text', '/ai-rost'), ('Talsyntes på svenska', '/talsyntes')]),
  '/text-fran-bild': dict(
    title='Bild till text – få text från bild, gratis | Uppläsaren',
    desc='Gör om en bild eller skärmbild till text. Lyssna på texten på svenska eller kopiera den. Gratis och utan konto. Bilden lämnar aldrig datorn.',
    h1='Bild till text: få texten uppläst eller kopierad',
    body=f"""<p class="lead">Klistra in en skärmbild eller öppna ett foto i Uppläsaren, så görs bilden om till text (OCR). Sedan kan du kopiera texten eller få den uppläst på svenska. Det är gratis, och bilden lämnar aldrig datorn.</p>
<h2>Så får du text från en bild</h2>
<ol>
<li>Ta en skärmbild av texten. I Windows trycker du Windows + Skift + S. På Mac trycker du Ctrl + Skift + Cmd + 4. På Chromebook trycker du Ctrl + Skift + Visa fönster.</li>
<li>Öppna upplasaren.se och tryck på Klistra in skärmbild. Ett foto eller en bildfil öppnar du med Öppna fil.</li>
<li>Texten i bilden läses in i rutan. Läs igenom den och tryck på Läs upp. Du kan också markera texten och kopiera den.</li>
</ol>
<div class="btns"><a class="btn primary" href="/">Läs text i en bild nu</a></div>
<p>Rader som bryts i bilden sätts ihop, så att uppläsningen flyter bättre. En rubrik på egen rad får stå kvar. Avstavade ord sätts ihop igen.</p>
<div class="box">Tjänster som gör om bild till text skickar ofta bilden till en server. I Uppläsaren läses bilden i din egen webbläsare.</div>
{faq_html(IMG_FAQ)}""",
    faq=IMG_FAQ,
    btns=[('Läs text i en bild nu', '/'), ('Läs upp PDF', '/las-upp-pdf'), ('Text till tal på svenska', '/text-till-tal'), ('Hjälpmedel vid dyslexi', '/dyslexi')],
    shot=('bild-till-text.jpg', 'Uppläsarens startläge med knapparna Klistra in text, Klistra in skärmbild, Prova med exempeltext och Öppna fil.', 'Tryck på Klistra in skärmbild, så läses texten i bilden in.')),  '/talsyntes-jamforelse': dict(
    title='TorTalk, ClaroRead, AppWriter, IntoWords, Stava Rex: pris',
    desc='TorTalk, ClaroRead, AppWriter och IntoWords jämförda: pris, plattformar, bildläsning. Stava Rex förklarat. Med källor och datum. Uppläsaren är ett gratis alternativ.',
    h1='Talsyntes jämförd: TorTalk, ClaroRead, AppWriter och IntoWords',
    body=f"""<p class="lead">TorTalk är den enda av de fyra talsynteserna som visar pris för privatpersoner: 69 kronor i månaden för Windows eller Mac, 29 kronor i månaden för mobilapparna. IntoWords ger pris i en offert. För ClaroRead och AppWriter hittade vi inget pris. Uppläsaren är gratis och läser upp svensk text utan att texten lämnar datorn.</p>
<div class="box">Vi som har skrivit sidan har gjort Uppläsaren. Därför har varje uppgift om de andra programmen en källa och ett datum. Ser du ett fel? Skriv till {CFG['contactEmail']}, så rättar vi det.</div>
<div class="box" id="cmpWarn" hidden>Uppgifterna om de andra programmen är äldre än 90 dagar. Kontrollera priser direkt hos leverantörerna.</div>
<h2 class="cmpOld">Programmen jämförda</h2>
{cmp_html()}
<h2>När passar ett annat program bättre?</h2>
<ul>
<li>Behöver du ordförslag eller tal till text passar AppWriter bättre. Behöver du stavningsstöd finns ClaroRead med stavning samt IntoWords. Uppläsaren läser bara upp.</li>
<li>Vill du ha en app i mobilen finns TorTalk och IntoWords. Båda finns för iPhone och Android. AppWriter finns för iPhone och iPad.</li>
<li>Vill du ha ett installerat program som fungerar utan nät finns IntoWords för Windows och Mac.</li>
<li>Behöver du andra språk än svenska har TorTalk många fler röster.</li>
<li>Har skolan eller högskolan redan en licens är det oftast enklast att använda den.</li>
</ul>
<h2>Det som redan finns i datorn</h2>
<p>Många datorer har gratis uppläsning inbyggd. Prova den gärna först.</p>
<ul>
<li>Word: Läs upp samt Avancerad läsare finns i Office 2019, Office 2021 och Microsoft 365.</li>
<li>Edge: Läs upp läser webbsidor högt.</li>
<li>Chromebook: Välj för att läsa upp slås på under Hjälpmedel i inställningarna.</li>
<li>iPad och iPhone: Läs upp markering finns under Hjälpmedel, Talat innehåll.</li>
</ul>
<p>De mest naturliga rösterna i Word, Edge och Chromebook kräver internet. På Chromebook skickas den markerade texten till Google när du använder en naturlig röst.</p>
<h2>När passar Uppläsaren?</h2>
<ul>
<li>När texten inte får lämna datorn, till exempel elevtexter, prov eller avtal.</li>
<li>När du vill börja direkt utan konto, installation eller kostnad.</li>
<li>På Chromebook och andra datorer där du inte kan installera program.</li>
</ul>
<h2>För skolans IT-avdelning</h2>
<p>Uppläsaren kräver inget konto. Ingen text skickas till oss, så det finns inga elevuppgifter hos oss. Källkoden är öppen, så att skolans IT-avdelning kan kontrollera det själv. Prova också så här: hämta rösten, stäng av internet, läs upp en text.</p>
<div class="btns"><a class="btn" href="/integritet">Integritetspolicy</a><a class="btn" href="{CFG['sourceUrl']}" rel="noopener">Källkod på GitHub</a></div>
<h2>Vad är Stava Rex?</h2>
<p>Stava Rex är ett stavningsprogram för svenska. Det kommer från samma leverantör som ClaroRead och AppWriter. Programmet finns för Windows, Mac, Google Dokument och som tillägg i Word. Det är ingen talsyntes.</p>
{faq_html(CMP_FAQ)}
<p class="muted">Källor: TorTalk (tortalk.se), Everway (everway.com/sv-se, shop.oribi.se), Vitec MV (vitec-mv.com/se), Chrome Web Store, App Store, Eskilstuna kommun, Högskolan i Borås (hb.se), Stockholms universitet (su.se), Karlstads universitet (kau.se), ClaroReads support (support.texthelp.com), Microsoft support, Googles hjälp för Chromebook, Apples användarhandbok för iPad. Kontrollerat den 10–11 december 2026.</p>""",
    faq=CMP_FAQ,
    btns=[('Prova Uppläsaren gratis', '/'), ('Talsyntes på svenska', '/talsyntes'), ('Extra anpassningar i skolan', '/extra-anpassningar'), ('Hjälpmedel vid dyslexi', '/dyslexi'), ('Bild till text', '/text-fran-bild')]),
}

def llms():
    return f"""# Uppläsaren

> {DESC}

Uppläsaren passar dig som har dyslexi eller andra läs- och skrivsvårigheter. Den passar också lärare som läser upp elevtexter, liksom alla som hellre lyssnar än läser. All uppläsning sker lokalt i webbläsaren med svensk talsyntes (Piper). Rösten hämtas en gång (cirka 60 MB). Sedan fungerar uppläsningen utan internet så länge sidan är öppen.

Pris: gratis, utan konto och utan reklam. Priset gäller den {PRICE_DATE}.

## Sidor
- [Uppläsaren]({SITE}/): själva verktyget. Klistra in text eller en skärmbild, eller öppna Word, PDF, ODT, RTF, textfil eller bild, och tryck Läs upp.
- [Text till tal på svenska]({SITE}/text-till-tal): hur det fungerar, röster, filer, MP3 och vanliga frågor.
- [Hjälpmedel vid dyslexi]({SITE}/dyslexi): uppläsning med markering, läsläge och den skollicens vi tar fram.
- [Talsyntes på svenska]({SITE}/talsyntes): vad talsyntes är, hur den fungerar och var den finns.
- [Extra anpassningar]({SITE}/extra-anpassningar): uppläsning med talsyntes som extra anpassning i skolan.
- [Svensk AI-röst gratis]({SITE}/ai-rost): gör en MP3-fil av text utan att texten laddas upp.
- [Läs upp PDF]({SITE}/las-upp-pdf): få PDF, Word, ODT och RTF upplästa på svenska.
- [TorTalk, ClaroRead, AppWriter och IntoWords jämförda]({SITE}/talsyntes-jamforelse): pris, plattformar och bildläsning med källor, och när ett annat program passar bättre.
- [Text från bild]({SITE}/text-fran-bild): läs in text från en skärmbild eller ett foto och få den uppläst. Bilden lämnar aldrig datorn.
- [Integritetspolicy]({SITE}/integritet): texten lämnar aldrig datorn; ingen spårning.
"""

URLS = ['/', *PAGES, '/integritet']

def cmp_age_warning():
    import datetime
    age = (datetime.date.today() - datetime.date.fromisoformat(CMP_CHECKED)).days
    if age > 75: print(f'VARNING: jämförelsen kontrollerades för {age} dagar sedan. Kontrollera uppgifterna i CMP och uppdatera CMP_CHECKED.')

def main(out):
    cmp_age_warning()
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
