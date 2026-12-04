# Video "Stasera in TV" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ogni giorno un video verticale di circa 30 secondi con il film consigliato di stasera in TV e 2 alternative, più la didascalia, pubblicati su `popcorno.it/video/stasera.mp4` e `.txt`.

**Architecture:** `video/scegli.ts` (puro, testato con vitest) trasforma `public/data/oggi.json` in un copione (`Copione`). `video/voce.py` legge il copione con edge-tts e scrive le durate. Remotion (`video/src/`) disegna le scene dal copione e fa l'MP4. `video/genera.mjs` mette in fila i tre passi. Il workflow `aggiorna.yml` lo lancia prima della build del sito.

**Tech Stack:** TypeScript, Remotion 4 (React 18), Python 3.12 + edge-tts + mutagen, ffmpeg (incluso in Remotion), vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-video-stasera-design.md`

## Global Constraints
- 1080x1920, 30 fps, durata totale 25-35 s.
- Solo film (`ty === "film"`), mai `kids`, inizio tra 20:30 e 21:45 compresi; preferenza ai canali gratis (`isFree`).
- Con meno di 2 film adatti: niente video, `genera.mjs` esce con codice 0 e scrive "niente video stasera", e cancella i vecchi `public/video/stasera.*` (un video di ieri sarebbe falso).
- Niente locandine, loghi o foto: solo testo, colori del titolo (`c`), emoji (`e`), colori e font del sito (`--notte #151a44`, `--luce #ffb547`, `--onda #ff4d6d`, `--testo #f3f1ff`, `--muto #a3a8da`; Bricolage Grotesque, Figtree da `public/fonts/`).
- Testi senza LLM: solo frasi a modello con i dati.
- Il sito non dipende da `video/`: suo `package.json`, sue dipendenze; la build del sito non cambia.
- Versioni esatte nel `package.json` di `video/` (niente `^`): `remotion`, `@remotion/cli`, `react`, `react-dom` alla versione 4.0.x stabile di oggi (la stessa per i pacchetti remotion).
- Link nella didascalia: `https://popcorno.it/?utm_source=instagram&utm_campaign=stasera` e `...utm_source=tiktok...`.
- Nomi dei canali da `SRC[k].n` (`src/lib/sources.ts`), voglie da `voglie()` e `MOODW` (`src/lib/genres.ts`), voto da `votoPesato()` (`src/lib/scoring.ts`).

## Review Focus
- Film dopo mezzanotte ("00:10") o prima delle 20:30: fuori, mai confusi con la prima serata → test in Task 1.
- Titoli lunghi (più di 30 caratteri, es. "La preda perfetta - A Walk Among the Tombstones"): il titolo va a capo e si rimpicciolisce, mai tagliato fuori schermo → controllo a vista in Task 3 con il titolo più lungo del giorno forzato.
- Caratteri strani nei dati (`Cos'� l'amore?`, apostrofi tipografici): il titolo con `�` va scartato, gli apostrofi letti bene dalla voce → test in Task 1.
- Voto assente (`v: 0` o mancante) o durata assente: la frase non dice "voto 0" né "0 minuti" → test in Task 1.
- edge-tts che non risponde in CI: il workflow non si ferma e il sito si pubblica lo stesso (passo con `continue-on-error`) → Task 4.

---

### Task 1: scelta dei film e copione

**Files:**
- Create: `video/scegli.ts`
- Test: `tests/video-scegli.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Scena = { id: "gancio" | "principale" | "alt1" | "alt2" | "finale"; voce: string; testo: string; film?: FilmVideo };
  export type FilmVideo = { t: string; canale: string; ora: string; voto?: number; dur?: number; voglia: string; e: string; c: [string, string] };
  export type Copione = { data: string; scene: Scena[]; didascalia: string };
  export function scegliFilm(items: Item[]): Item[];        // 0..3 film, il primo è il principale
  export function copione(pal: { data: string; items: Item[] }): Copione | null;  // null se meno di 2 film
  ```

- [ ] **Step 1: test che falliscono** in `tests/video-scegli.test.ts`, con film finti costruiti come in `tests/tv-stasera.test.ts`:
  - `scegliFilm` scarta serie, `kids`, orari `20:29`, `21:46`, `00:10`, titoli con `�`; tiene `20:30` e `21:45`.
  - a parità di voto un film su canale gratis (`iris`) viene prima di uno Sky (`skycin1`).
  - le 2 alternative hanno una voglia (`voglie(it)[0]`) diversa dal principale e tra loro quando possibile; se non c'è, si accetta la stessa.
  - `copione` con 1 solo film adatto → `null`; con 3 → 5 scene nell'ordine `gancio, principale, alt1, alt2, finale`; con 2 → 4 scene (niente `alt2`).
  - scena `principale`: `voce` contiene titolo, `SRC[s].n` e orario ("alle 21 e 13"), e "voto 8,7" solo se `v` > 0; "2 ore e 47 minuti" da `dur: 167` solo se `dur` > 0.
  - `didascalia` contiene i 3 titoli con canale e orario, i due link utm della sezione Global Constraints, e `#stasera #film #cosaguardo`.
  - con `oggi.json` vero (`scratchpad/test-algoritmo/dati-0212/oggi.json` copiato in `tests/fixtures/oggi-video.json`) la durata stimata della voce (parole / 2,6 al secondo) di tutte le scene è tra 22 e 32 s.
- [ ] **Step 2:** `npx vitest run tests/video-scegli.test.ts` → FAIL (modulo mancante).
- [ ] **Step 3: implementa `video/scegli.ts`.** Punteggio dei film = `votoPesato(it) + Math.min(3, Math.log10((it.pop||0)+1)) + (isFree(it) ? 1 : 0)`. Orario parlato: "alle 21 e 13", "alle 21" per i minuti 00. Frasi fisse:
  - gancio: voce "Cosa guardi stasera? Te lo dico in trenta secondi." testo "Cosa guardi stasera? 🍿"
  - principale: "Stasera il mio consiglio è {t}, alle {ora} su {canale}. {Voto 8,7 su TMDB. }{Dura 2 ore e 47 minuti, }perfetto se hai voglia di {MOODW[voglia]}."
  - alt: "Se invece vuoi {MOODW[voglia]}: {t}, alle {ora} su {canale}."
  - finale: voce "Non ti convince? Popcorno trova quello giusto per te. Vai su popcorno punto it." testo "popcorno.it"
- [ ] **Step 4:** test → PASS; `npx tsc --noEmit -p .` pulito.
- [ ] **Step 5: commit** `Video: scelta dei film di stasera e copione`.

### Task 2: voce e durate

**Files:**
- Create: `video/voce.py`, `video/requirements.txt` (`edge-tts==<versione di oggi>`, `mutagen==<versione di oggi>`)
- Test: `tests/video-voce.test.ts` (lancia Python come `tests/riserva-epg.test.ts`, con edge-tts finto)

**Interfaces:**
- Consumes: `Copione` scritto in JSON da Task 4 (`video/public/copione.json`).
- Produces: `video/public/voce/<id>.mp3` e `video/public/copione.json` arricchito con `durata` (secondi, float) per ogni scena: `durata = lunghezza mp3 + 0.35`.
- `python video/voce.py <copione.json> <cartella voce>`; voce `it-IT-DiegoNeural`, `rate="+8%"`.

- [ ] **Step 1: test che fallisce:** con un modulo `edge_tts` finto (che scrive un mp3 di silenzio di 1 s preso da `tests/fixtures/silenzio-1s.mp3`, generato una volta con ffmpeg) il copione esce con `durata` ≈ 1.35 per ogni scena e un file per scena.
- [ ] **Step 2:** test → FAIL.
- [ ] **Step 3: implementa `video/voce.py`** (asyncio, una scena alla volta; 2 tentativi per scena; se fallisce ancora esce con codice 2).
- [ ] **Step 4:** test → PASS. Prova vera: `python video/voce.py` su un copione di Task 1 → 4-5 mp3 che si sentono in italiano.
- [ ] **Step 5: commit** `Video: voce con edge-tts e durate delle scene`.

### Task 3: le scene in Remotion

**Files:**
- Create: `video/package.json`, `video/tsconfig.json`, `video/remotion.config.ts`, `video/src/index.ts`, `video/src/Root.tsx`, `video/src/Stasera.tsx`, `video/src/scene/{Gancio,Film,Finale}.tsx`, `video/src/stile.ts`
- Modify: `.gitignore` (`video/node_modules`, `video/public/voce`, `video/public/copione.json`, `video/out`)

**Interfaces:**
- Consumes: `video/public/copione.json` (Copione con `durata`), `video/public/voce/<id>.mp3`, font copiati in `video/public/fonts/` da `genera.mjs`.
- Produces: composizione `Stasera` (1080x1920, 30 fps); `calculateMetadata` = somma di `Math.ceil(durata*30)`.

- [ ] **Step 1:** `cd video && npm init -y`, installa con versione esatta `remotion @remotion/cli react react-dom` (vedi Global Constraints); aggiungi `"render": "remotion render src/index.ts Stasera out/stasera.mp4"`.
- [ ] **Step 2: scene.**
  - Sfondo `--notte` con alone `--luce`.
  - In alto la marca "popcorno" e la data ("giovedì 4 dicembre").
  - `Film`:
    - emoji grande, poi titolo (Bricolage 96px, che scende fino a 64px e va a capo se è lungo);
    - riga "21:13 · Iris" in `--luce`;
    - barra del voto che si riempie fino a `v/10` con `spring`, durata "2 h 47 min", voglia come etichetta;
    - per le alternative, card più piccola con la scritta "Se vuoi {voglia}".
  - Sottotitoli: la `testo` della scena in basso, a 2 righe massimo.
  - Ogni scena entra con dissolvenza e scivolata di 12 frame.
- [ ] **Step 3: prova a vista.**
  - Copione di oggi, poi `npx remotion still src/index.ts Stasera out/f.png --frame=<metà di ogni scena>`.
  - Guarda le immagini: niente testo tagliato, titoli leggibili a 360px di larghezza.
  - Ripeti forzando il titolo più lungo del giorno come principale.
- [ ] **Step 4:** `npm run render` → `out/stasera.mp4`. Controlla con `ffprobe`: 1080x1920, 30 fps, audio presente, durata 25-35 s.
- [ ] **Step 5: commit** `Video: scene in Remotion`.

### Task 4: un comando solo e il workflow

**Files:**
- Create: `video/genera.mjs`
- Modify: `.github/workflows/aggiorna.yml` (nuovo passo dopo "Componi public/data/oggi.json", prima di "Build"), `.gitignore` (`public/video/`)

**Interfaces:**
- Consumes: `copione()` (Task 1), `video/voce.py` (Task 2), composizione `Stasera` (Task 3).
- Produces: `public/video/stasera.mp4`, `public/video/stasera.txt` (didascalia).
- `node video/genera.mjs [percorso oggi.json]`, di default `public/data/oggi.json`. Esegue `copione()` con `tsx`, poi voce, poi render; copia i font.

- [ ] **Step 1:** `genera.mjs` in locale sui dati di oggi → i due file in `public/video/`. Senza film adatti (copione `null`) cancella i vecchi file ed esce con 0.
- [ ] **Step 2: passo del workflow "Video di stasera".**
  - Installa: `pip install -r video/requirements.txt` e `npm ci --prefix video`.
  - Prepara Chrome: `npx --prefix video remotion browser ensure`.
  - Genera: `node video/genera.mjs`.
  - `continue-on-error: true`, timeout di 10 minuti.
  - Cache npm di `video/` con chiave sul `package-lock.json` di `video/`.
- [ ] **Step 3: verifica.** Push, giro manuale del workflow (`gh workflow run aggiorna.yml`), poi:
  - `curl -sI https://popcorno.it/video/stasera.mp4` → 200, `content-type: video/mp4`;
  - `curl -s https://popcorno.it/video/stasera.txt` → didascalia di oggi.
- [ ] **Step 4: commit** `Video: generato ogni giorno e pubblicato su popcorno.it/video/`.

### Task 5 (dopo, quando gli account ci sono): pubblicazione automatica
Fuori da questo piano: serve un piano a parte quando l'utente ha creato gli account.
- **Instagram:** account professionale collegato a una pagina Facebook e Graph API (`/media` con `media_type=REELS` e `video_url=https://popcorno.it/video/stasera.mp4`, poi `/media_publish`).
- **TikTok:** Content Posting API, che finché TikTok non approva l'app pubblica solo video privati.
- **Token:** vanno in GitHub Secrets e li inserisce l'utente.
