# Video del giorno a formati diversi (fase 1): piano dei lavori

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reel del giorno con formato per giorno della settimana (mer "Che voglia hai?", ven "Al cinema questo weekend", altri giorni "Stasera in TV" con frasi a rotazione), pubblicato verso le 19:30, e post Facebook dei cinema più vario.

**Architecture:** `video/scegli.ts` sceglie il formato dalla data e produce un `Copione` con i testi di ogni scena; le scene Remotion leggono i testi dal copione invece di averli fissi. `genera.ts` passa anche gli orari dei cinema. Orario: un timer in più nel Worker e la soglia dell'ora nel workflow.

**Tech Stack:** TypeScript, Remotion, vitest, GitHub Actions, Cloudflare Worker crons.

**Spec:** `docs/superpowers/specs/2026-12-28-video-formati-design.md`

## Global Constraints
- Niente LLM: solo frasi a modello.
- Mai un video falso: dati insufficienti → ripiego su "Stasera in TV"; nemmeno quello → nessun video (come oggi, `copione` restituisce `null`).
- Stessa data → stessi testi (il video si rigenera alle 7:40, 15:10, 18:20 e 19:30).
- Giorno della settimana nel fuso Europe/Rome, calcolato da `pal.data` ("YYYY-MM-DD").
- Gli id delle scene restano `gancio | principale | alt1 | alt2 | finale` (voce.py crea `voce/<id>.mp3`).
- Testi all'utente in italiano; commit con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
- Titoli del cinema scritti diversamente tra orari e `oggi.json` ("Dune: Parte Tre" / "DUNE - PARTE TRE"): l'incrocio deve normalizzare (minuscole, senza accenti e punteggiatura) → test in Task 3.
- File di servizio `_schede.json`/`_tmdb.json` nella cartella degli orari: vanno ignorati → test in Task 3.
- Mercoledì con solo due voglie diverse in prima serata: ripiego su "Stasera in TV", non un video a due voglie → test in Task 2.
- Venerdì senza cartella degli orari (giro da push, cache mancante): ripiego → test in Task 3.
- Titolo lungo nell'etichetta "Vuoi evadere dalla realtà?": la card non deve uscire dallo schermo → controllo nel rendering di Task 4.

---

### Task 1: Frasi a rotazione e formato nel copione ("Stasera in TV")

**Files:**
- Modify: `video/scegli.ts`
- Test: `tests/video-scegli.test.ts`

**Interfaces:**
- Produces: `export type Formato = "stasera" | "voglie" | "cinema"`; `Copione` gains `formato: Formato`; `Scena` gains optional `etichetta?: string` (testo grande sopra la card) and `sotto?: string` (seconda riga di gancio/finale); `FilmVideo` gains optional `sale?: number`.
- Produces: `export function scegliFrase<T>(data: string, chiave: string, frasi: T[]): T` — deterministic (hash of `data + chiave` modulo length).
- Produces: `export function giornoSettimana(data: string): number` — 1 = lunedì … 7 = domenica.
- Produces: `export function copioneStasera(pal: { data: string; items: Item[] }): Copione | null` — the current `copione` body, with `formato: "stasera"` and gancio/finale/caption opening drawn via `scegliFrase` from pools of at least 5 (gancio voce + testo + sotto), 4 (finale), 4 (prima riga didascalia). The first entry of each pool is today's text, so existing assertions keep passing for some dates.

- [ ] **Step 1: Write failing tests** in `tests/video-scegli.test.ts`:
  - `scegliFrase("2026-12-28", "gancio", ["a","b","c"])` returns the same value on two calls; across the 7 dates `2026-12-28`…`2027-01-03` at least 2 distinct values come out.
  - `giornoSettimana("2026-12-30") === 3`, `giornoSettimana("2027-01-01") === 5`, `giornoSettimana("2027-01-03") === 7`.
  - `copioneStasera(pal(...))!.formato === "stasera"`; the gancio `testo` of two different dates differ for at least one pair among 7 consecutive dates.
  - Existing `copione` tests: switch the ones asserting exact gancio/finale text to assert membership in the exported pools (`GANCI_STASERA`, `FINALI_STASERA`).
- [ ] **Step 2:** `npx vitest run tests/video-scegli.test.ts` → FAIL (`scegliFrase` not exported).
- [ ] **Step 3: Implement** in `video/scegli.ts`. Keep `copione` exported as the dispatcher (Task 2 and 3 extend it): for now `copione = (pal) => copioneStasera(pal)`.
- [ ] **Step 4:** `npx vitest run tests/video-scegli.test.ts tests/video-genera.test.ts` → PASS.
- [ ] **Step 5: Commit** "Video: frasi del gancio e della chiusura a rotazione, formato nel copione".

### Task 2: Formato del mercoledì "Che voglia hai?"

**Files:** Modify `video/scegli.ts`; Test `tests/video-scegli.test.ts`

**Interfaces:**
- Consumes: Task 1 (`scegliFrase`, `giornoSettimana`, `Formato`).
- Produces: `export function copioneVoglie(pal): Copione | null` — `null` unless 3 suitable films (`adatto`, ordered by `punti`) with 3 different first voglie exist. Scenes: `gancio` (testo "Che voglia hai stasera?" or a rotating variant), `principale`/`alt1`/`alt2` each with `etichetta = "Vuoi " + MOODW[voglia] + "?"` (e.g. "Vuoi ridere?") and voce `"Vuoi ridere? <titolo>, alle <ora> su <canale>."`, `finale` with testo "popcorno.it" and sotto "fai il quiz: 3 domande e trovi il tuo film". Caption: one line per voglia `"<e> Vuoi ridere? <titolo> · <ora> · <canale>"`, then quiz line and hashtag (`hashtag()` + `#chevogliahai`).
- Produces: `copione(pal, cinema?)` dispatches: day 3 → `copioneVoglie(pal) ?? copioneStasera(pal)`.

- [ ] **Step 1: Failing tests:** wednesday `2026-12-30` with films A (dramma), B (COMMEDIA), C (AZIONE) → `formato === "voglie"`, `scene[1].etichetta` starts with "Vuoi ", three different etichette; same films with only 2 voglie → `formato === "stasera"`; same 3 films on `2026-12-29` (martedì) → `"stasera"`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `npx vitest run tests/video-scegli.test.ts` → PASS.
- [ ] **Step 5: Commit** "Video: il mercoledì \"Che voglia hai?\"".

### Task 3: Formato del venerdì "Al cinema questo weekend"

**Files:** Modify `video/scegli.ts`, `video/genera.ts`; Test `tests/video-scegli.test.ts`, `tests/video-genera.test.ts`

**Interfaces:**
- Consumes: Task 1–2. `oggi.json` has `cinema: Item[]` (fields `t, e, c, v, dur, pop`, `ty: "cinema"`). City files `{citta, agg, sale: [{n, ind, url, f: [{t, o}]}]}`.
- Produces: `export type CittaOrari = { citta: string; sale: { f: { t: string }[] }[] }`.
- Produces: `export function normTitolo(t: string): string` — lowercase, no diacritics, only `[a-z0-9]`.
- Produces: `export function copioneCinema(pal: { data: string; items: Item[]; cinema?: Item[] }, citta: CittaOrari[]): Copione | null` — ignore entries without an array `sale`; count venues per `normTitolo`; keep titles that match a `pal.cinema` item; top 3 by venues (tie: `pop`). `null` if fewer than 3 or fewer than 10 cities. `FilmVideo` with `sale`, `canale: ""`, `ora: ""`. Scenes: gancio "Al cinema questo weekend", film voce `"<titolo>: in <N> sale in Italia."` (+ voto if present), finale testo "popcorno.it/cinema" sotto "orari e sale della tua città". Caption lines `"<e> <titolo> · in <N> sale"`, closing `"Orari di oggi in <K> città su popcorno.it/cinema/ 👉 link in bio"`, hashtag fissi + `#alcinema #filmalcinema #weekend`.
- Produces: `copione(pal, citta: CittaOrari[] = [])`: day 5 → `copioneCinema(pal, citta) ?? copioneStasera(pal)`.
- Produces in `video/genera.ts`: reads `public/data/cinema/*.json` next to `oggi.json` (`dirname(oggi)/cinema`), skipping `index.json` and names starting with `_`, missing folder → `[]`; passes it to `copione`.

- [ ] **Step 1: Failing tests:** friday `2027-01-01` with 10 cities, cinema items "Dune: Parte Tre", "Avengers: Doomsday", "Wicked", "Rara" and orari titled "DUNE - PARTE TRE" in 12 venues, Avengers 10, Wicked 8, Rara 1 → `formato === "cinema"`, `scene[1].film!.sale === 12`, `scene[1].film!.t === "Dune: Parte Tre"`; plus `{m1: {d: "x"}}` in the cities array is ignored; with 9 cities → `"stasera"`; with `[]` → `"stasera"`. In `tests/video-genera.test.ts`, follow its existing pattern to check a missing `cinema/` folder still produces the video.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `npx vitest run tests/video-scegli.test.ts tests/video-genera.test.ts` → PASS.
- [ ] **Step 5: Commit** "Video: il venerdì \"Al cinema questo weekend\"".

### Task 4: Scene con testi dal copione e colore per formato

**Files:** Modify `video/src/Stasera.tsx`, `video/src/scene/Gancio.tsx`, `video/src/scene/Finale.tsx`, `video/src/scene/Film.tsx`, `video/src/stile.ts`, `video/src/Root.tsx`

**Interfaces:**
- Consumes: `Copione.formato`, `Scena.testo/sotto/etichetta`, `FilmVideo.sale`.
- Produces: `export const ACCENTO: Record<Formato, string>` in `stile.ts` (stasera = `C.luce`; voglie and cinema: two new distinct colours); `Gancio({ data, titolo, sotto, formato })`, `Finale({ titolo, sotto, formato })`; `Film` shows `etichetta` when present and, when `film.sale`, "in N sale" instead of the OSD time and channel. The OSD line in Gancio reads "▶ STASERA", "▶ CHE VOGLIA HAI" or "▶ AL CINEMA" per formato. `Root.tsx` `vuoto` gets `formato: "stasera", hashtag: ""` (fixes the existing tsc error).

- [ ] **Step 1:** `npx tsc --noEmit -p video` → no errors.
- [ ] **Step 2:** Local render of each formato with a hand-made copione from Tasks 1–3 (`npx tsx video/genera.ts <oggi di prova>` with dates 2026-12-28, 2026-12-30, 2027-01-01, real `public/data/oggi.json` downloaded from popcorno.it and the scratchpad orari); extract frames at 1s, 6s, 12s with ffmpeg and look at them: text inside the safe area, longest etichetta on one or two lines.
- [ ] **Step 3: Commit** "Video: scene con i testi del copione e un colore per formato".

### Task 5: Reel alle 19:30 e post Facebook dei cinema più vario

**Files:** Modify `wrangler.jsonc`, `.github/workflows/aggiorna.yml`, `video/cinema-weekend.ts`; Test `tests/cinema-weekend.test.ts`

**Interfaces:**
- `wrangler.jsonc` crons: add `"30 18 * * *"  // 19:30: Reel di stasera` (comment style as the others).
- Workflow: Instagram (line ~232) and Facebook (line ~259) Reel conditions `h >= '18'` → `h >= '19'`.
- Produces in `cinema-weekend.ts`: `testoPost(film: string[], numeroCitta: number, giorno: string, data: string, scoperta?: string): string` — opening chosen with `scegliFrase(data, "fb-cinema", APERTURE)` (≥ 4 openings including today's), optional line `"💎 Da scoprire: <titolo>"`; `export function daScoprire(citta, voti: Map<string, number>, esclusi: string[]): string | undefined` — highest vote among titles in ≥ 20 venues not in `esclusi`. Votes from `public/data/oggi.json` `cinema` (normTitolo match).

- [ ] **Step 1: Failing tests:** `testoPost` on two dates 7 days apart gives different first lines for at least one pair among 4 consecutive Saturdays; with scoperta contains "Da scoprire: X"; `daScoprire` ignores titles in 19 venues and titles in `esclusi`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement; update the CLI part to pass `data` and the scoperta.
- [ ] **Step 4:** `npx vitest run tests/cinema-weekend.test.ts` → PASS; YAML parses (`python -c "import yaml,sys;yaml.safe_load(open(sys.argv[1]))" .github/workflows/aggiorna.yml`).
- [ ] **Step 5:** full `npm test` (only the 6 known `tests/db/rls.test.ts` failures), `git checkout src/routeTree.gen.ts`.
- [ ] **Step 6: Commit** "Reel alle 19:30 e post dei cinema con aperture a rotazione e un film da scoprire", push. The Worker cron goes live with the main deploy.
