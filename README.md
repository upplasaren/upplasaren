# Uppläsaren

Svensk text till tal som körs helt i webbläsaren. Klistra in en text och få den uppläst med markering av ord och mening. Texten lämnar aldrig datorn.

Uppläsaren byggdes för lärare som behöver läsa elevtexter och prov, till exempel vid dyslexi, utan att skicka elevuppgifter till någon molntjänst.

## Så fungerar det

- **Allt körs lokalt.** Rösten (Piper) körs i webbläsaren med WebAssembly. Ingen server tar emot texten.
- **Nätverket är spärrat.** Sidans säkerhetspolicy (Content-Security-Policy) tillåter bara nedladdning av röstmodeller från Hugging Face, plus en valfri anonym räknare (se nedan). Allt annat blockeras av webbläsaren.
- **Rösten laddas ner en gång** (ca 60 MB) och sparas i webbläsaren. Sedan fungerar uppläsningen utan internet.
- **Bättre svenskt uttal.** Uttalet från espeak-ng rättas med en svensk uttalsordlista (Folkets lexikon), regler för böjningar och sammansättningar och en handskriven lista för lånord. Användaren kan lägga till egna ord.

Kontrollera själv: ladda ner rösten, stäng av internet och läs upp en text.

## Bygga

Kräver Node.js och Python 3 med `piper-tts` (`pip install piper-tts`).

```bash
bash build/bygg.sh
```

Resultatet blir `index.html`, en enda fil som kan öppnas direkt eller läggas upp på valfri statisk webbhotell (t.ex. GitHub Pages). Bygget går att återskapa: samma källkod ger exakt samma fil.

## Publicering (Cloudflare Pages)

Byggkommando `bash build/pages.sh`, utdatamapp `dist`. Bygget kopierar `index.html` och hämtar de svenska rösterna från Hugging Face, delade i bitar under 25 MiB (`build/fetch_voices.py`). Sidan laddar sedan rösten automatiskt från sin egen adress.

Inställningar finns i `build/config.json`:

| Fält | Betydelse |
|---|---|
| `contactEmail` | Adress för knappen *Skicka intresseanmälan* (skollicens). Tomt = knappen döljs. |
| `sourceUrl` | Länk för knappen *Källkod på GitHub*. Tomt = knappen döljs. |
| `voiceSource` | `"self"` = hämta rösterna från samma webbplats (Cloudflare Pages). Som lokal fil används alltid Hugging Face. |
| `statsUrl`, `statsKey` | Supabase-projektets URL och anon-nyckel för anonym räkning. Tomt = ingen räkning alls. Tabellen skapas med `supabase.sql`. |

Den anonyma räkningen skickar bara ett händelsenamn (`open`, `play`, `voice_downloaded`, `school_interest`), aldrig text eller något som identifierar besökaren.

## Licenser och källor

Uppläsaren är fri programvara under **GPL-3.0-or-later** (se `LICENSE`).

| Del | Licens |
|---|---|
| [Piper](https://github.com/rhasspy/piper), röstmotor | MIT |
| Svenska röster från [piper-voices](https://huggingface.co/rhasspy/piper-voices): NST / Alma / Lisa | CC0 / CC BY 4.0 / MIT |
| [espeak-ng](https://github.com/espeak-ng/espeak-ng) och piper-phonemize (via `@diffusionstudio/piper-wasm`) | GPL-3.0 |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | MIT |
| Uttalsordlista: [Folkets lexikon](https://folkets-lexikon.csc.kth.se/) (Viggo Kann och Joachim Hollman, KTH) via [ipa-dict](https://github.com/open-dict-data/ipa-dict) | CC BY-SA 2.5 |

Den bearbetade uttalsordlistan (`build/mklex.py` + `build/ipa-dict-sv.txt` → inbakad i `index.html`) delas under CC BY-SA 2.5.
