# Video del giorno a formati diversi: prima fase (28/12/2026)

## Perché
Il Reel di ogni sera (Instagram e pagina Facebook) è sempre lo stesso video: gancio uguale, tre film in TV,
stessa grafica. L'utente lo trova "sempre uguale e ripetitivo"; i Reel restano tra 100 e 160 visualizzazioni.
L'unico andato meglio (20/12, circa 690) è uscito alle 19:27 invece che alle 18:23.

## Obiettivi
- Un formato diverso per giorno della settimana; in questa prima fase due formati nuovi:
  - **mercoledì "Che voglia hai?"**: tre voglie diverse, un film in TV stasera per ognuna;
  - **venerdì "Al cinema questo weekend"**: i film più programmati nelle sale italiane.
- Gli altri giorni resta "Stasera in TV", ma con il gancio e le frasi che ruotano da una raccolta.
- Il Reel esce verso le 19:30 invece che alle 18:20.
- Il post Facebook dei cinema del sabato e della domenica cambia apertura ogni settimana e aggiunge
  un film "da scoprire".

## Non obiettivi (fasi dopo, se i numeri lo giustificano)
- Gli altri formati proposti: "Gratis stasera" (mar), "Arrivati in streaming" (gio), "Un classico stasera" (dom).
- TikTok.

## Anti-obiettivi
- Niente LLM: solo frasi a modello (come nel progetto del video, 4/12), per non inventare dati.
- Mai un video falso: se un formato non ha dati sufficienti si torna a "Stasera in TV", e se nemmeno quello
  ha film non c'è video (comportamento di oggi).
- Nessun lavoro manuale per l'utente.

## Approcci considerati
- **A. Rotazione dei formati per giorno** (scelto dall'utente): varietà vera, usa dati che il sito ha già;
  più lavoro (un formato alla volta).
- B. Stesso video con frasi, colori e voci che cambiano: veloce ma il contenuto resta "3 film in TV".
- C. Testi scritti ogni giorno da un'intelligenza artificiale: costo giornaliero e rischio di dettagli inventati.

## Come
**Scelta del formato** (`video/scegli.ts`): `copione(pal, cinema?)` guarda il giorno della settimana di `pal.data`
(fuso di Roma) e chiama `copioneVoglie` (mer), `copioneCinema` (ven) o `copioneStasera` (gli altri giorni e
ripiego). Il `Copione` ha un campo nuovo `formato: "stasera" | "voglie" | "cinema"`.

**Frasi che ruotano**: per ogni formato una raccolta di ganci, chiusure e righe di didascalia; la scelta dipende
dalla data (stessa data, stessa frase: il video generato alle 7:40, 15:10 e 18:20 non cambia testo).

**"Che voglia hai?"**: tre film in prima serata (stesse regole di `adatto`/`punti`) con tre voglie diverse
(serve averne tre, altrimenti ripiego su "Stasera in TV"). Scene: gancio "Che voglia hai stasera?",
poi per ogni voglia un'etichetta grande ("Vuoi ridere?") e la card del film, chiusura con il quiz di popcorno.it.

**"Al cinema questo weekend"**: da `public/data/cinema/*.json` (solo i file con `sale`, non i file di servizio)
si contano le sale per titolo; si incrociano con `pal.cinema` (oggi.json: emoji, colori, voto, durata) per titolo
normalizzato. I primi 3 con scheda; servono almeno 3 film e 10 città, altrimenti ripiego. La card mostra
"in N sale" al posto di ora e canale. Chiusura e didascalia portano a popcorno.it/cinema/ ("orari della tua città").
`genera.ts` legge la cartella degli orari e la passa a `copione`.

**Grafica** (`video/src`): ogni formato ha un suo accento di colore sul fondo e un'etichetta diversa;
le scene restano `Gancio`, `Film`, `Finale` con le varianti per formato (la card del cinema senza l'orario OSD).

**Orario**: un quarto timer del Worker, `30 18 * * *` (19:30 in inverno, 20:30 con l'ora legale), in
`wrangler.jsonc`. Nel workflow i passi Instagram e Facebook pubblicano da `h >= '19'` invece che `'18'`;
il giro delle 18:20 resta riserva per la guida e il video sul sito. Rischio accettato: se il giro delle 19:30
non parte, quel giorno il Reel non esce (si vede nei log).

**Post Facebook dei cinema** (`video/cinema-weekend.ts`): 4 o 5 aperture che ruotano per settimana; un film
"da scoprire" = il film con il voto più alto tra quelli in almeno 20 sale e fuori dai primi 4.

## Test
Vitest: scelta del formato per giorno e ripieghi; frasi deterministiche per data; conteggio sale e incrocio
titoli per il cinema; tre voglie diverse; post Facebook con apertura e film da scoprire. Una prova di rendering
locale di ciascun formato prima di pubblicare.

## Lasciato a chi costruisce
Testi esatti delle raccolte di frasi, colori d'accento, misure delle card.
