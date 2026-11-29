# Crescita in Italia: misure, pagine per Google, condivisione

Data: 2026-11-29

## Perché
Popcorno deve diventare un'entrata vera, partendo dall'Italia. Oggi ha ~25-30 persone reali (tolti bot e visite
del proprietario), tutte da link condivisi a mano, nessuna da Google. Il proprietario ha poche ore a settimana,
nessun budget, e vuole solo programmare: niente video, niente pubblicità a pagamento.

## Approcci considerati
- **A. Pagine automatiche per Google** (scelto, motore principale): migliaia di pagine che rispondono a ricerche
  quotidiane, rigenerate dal workflow 3 volte al giorno. Lento (3-6 mesi) ma cumulativo e senza manutenzione.
- **B. Prodotto che si condivide** (scelto, in piccolo): card "stasera guardiamo" per WhatsApp e notifica serale.
- **C. Canali social automatici**: scartato per ora, poca crescita senza volto/video.

## Obiettivi
1. Misurare: sapere quali pagine Google indicizza e per quali ricerche compariamo; vedere su PostHog chi arriva da Google.
2. Pagine per canale: "Rai 1 stasera" ecc.
3. Pagine per titolo: "dove vedere [titolo]".
4. Card da condividere e notifica serale.
5. Monetizzazione (dopo): licenza commerciale TMDB, fonte con licenza per la guida TV, affiliati, poi pubblicità.

## Non obiettivi / anti-obiettivi
- Nessuna pagina "vuota" o duplicata in massa: Google penalizza i siti con migliaia di pagine povere.
  Ogni pagina generata deve avere contenuto proprio (programmi, orari, trama, dove vederlo).
- Niente link che guadagnano prima di avere la licenza TMDB commerciale.
- Gli agenti non uniscono nulla su `main` e non fanno deploy: `main` va online da solo 3 volte al giorno.
  Ogni punto arriva come pull request, il proprietario la unisce.

## Vincoli
- Le pagine statiche le genera `scripts/pagine.py` nel workflow `aggiorna.yml` (cartella `public`), che rigenera anche `sitemap.xml`.
- Sito su Cloudflare Worker con asset statici: limite di file per versione (20.000 sul piano gratuito).
  Le pagine per titolo vanno limitate (vedi punto 3).
- Guida TV da superguidatv.it (`scripts/guida.py`): oggi solo la giornata corrente.

## Punto 1: misurare
- Google Search Console: proprietà di dominio `popcorno.it` (verifica DNS TXT su Cloudflare, la fa il proprietario
  o Claude nel browser con il suo permesso), invio di `https://popcorno.it/sitemap.xml`.
- PostHog: dashboard "Crescita" con visitatori senza utenti interni, canale d'arrivo (in evidenza Organic Search),
  pagine d'ingresso da Google, imbuto visita → accendi → proposta → visto.
- `public/sitemap.xml` nel repository è vecchio (7 indirizzi); quello vero lo genera il workflow. Chiamata di Claude:
  lasciarlo, non è servito al sito? Da verificare: se il deploy usa la copia del repo quando il workflow non gira, va rigenerato.

### Esito punto 1 (2026-11-29)
- Search Console era già attiva (proprietà di dominio, sitemap inviata il 7/11, letta il 28/11: 210 pagine rilevate).
- Indicizzazione: **12 indicizzate**, 94 "scansionate ma non indicizzate" (quasi tutte `/cinema/<città>/`, convalida
  non riuscita il 14/11), 43 "rilevate ma non scansionate". Google le giudica pagine povere o simili tra loro.
- Ultimi 28 giorni: 849 impressioni, 3 clic, posizione media 32. Ricerche: "film cinema oggi", "programmazione cinema <città>".
- Dashboard PostHog "Crescita" (id 1162774): visitatori reali al giorno, sessioni per canale, pagine d'ingresso da
  Google, percorso fino a "visto".
- **Buco di misura**: le pagine statiche di `scripts/pagine.py` non caricano PostHog, quindi chi arriva da Google
  su quelle pagine non si vede. Va aggiunto un caricamento leggero (solo pagina vista, tramite il relay
  `RELAY_PATH`, rispettando la scelta "niente statistiche" `popcorno-no-statistiche`).

**Conseguenza sul piano**: la qualità viene prima della quantità. Il branch `pagine-cinema` (pagine città più ricche)
va unito presto. Le pagine per titolo partono con un numero piccolo (~1.000) e crescono solo se Google le indicizza.
Decisione del proprietario (29/11): si resta a 1.000; verso il 15-20/12 si guarda Search Console e, se le
`/dove-vedere/` vengono indicizzate, si sale a 3.000 (`DOVE_VEDERE_LIMITE`) e poi a 5.000.

## Punto 2: pagine per canale (scelte di Claude, correggibili)
- Indirizzo: `/stasera-in-tv/<canale>/` (es. `/stasera-in-tv/rai-1/`), una per ogni canale in `data/tv.json`.
- Contenuto: programmi della giornata con orari, in evidenza la prima serata, trama breve e voto per i film,
  link agli altri canali e alla pagina "stasera in TV". Dati strutturati (schema.org `BroadcastEvent`).
- "Domani" solo se la fonte lo fornisce senza ulteriore scraping; altrimenti escluso.

## Punto 3: pagine per titolo (scelte di Claude, correggibili)
- Indirizzo: `/dove-vedere/<slug>-<id-tmdb>/`.
- Solo titoli con trama italiana e almeno un modo per vederli (piattaforma, TV, cinema), ordinati per popolarità,
  si parte con ~1.000 pagine (limite configurabile, tetto ~5.000) per non creare pagine povere.
- Contenuto: dove vederlo (abbonamento, noleggio, gratis, in TV stasera, al cinema), trama, voto, cast principale,
  titoli simili con link. Dati strutturati `Movie`/`TVSeries`.
- Link dalle pagine per piattaforma, dai film al cinema e dalle pagine canale.

## Punto 4: condivisione
- Card: immagine generata per la proposta (titolo, locandina, dove e quando) e pulsante "Manda su WhatsApp" con link
  a una pagina di arrivo che mostra quella proposta e invita a fare il quiz. Evento PostHog `condividi` già esiste.
- Notifica serale: web push opzionale verso le 20:00 con la proposta del giorno; iscrizioni salvate su Supabase
  (progetto popcorno), invio dal cron del Worker. Seconda fase rispetto alla card.

## Come si lavora
- Punto 1 lo fa Claude in questa sessione, con il proprietario per le parti sul suo account Google e su Cloudflare.
- Dopo il punto 1, agenti in parallelo, ognuno nel suo git worktree, sui punti 2, 3 e 4 (card): piano, codice, test,
  pull request. Claude rivede ogni pull request prima di passarla al proprietario.
- Punto 5 resta al proprietario (contratti e licenze); Claude prepara le email e la lista degli affiliati.

## Lasciato a chi costruisce
Grafica delle pagine coerente con le pagine esistenti di `pagine.py`, testi dei titoli e descrizioni per Google,
dettagli dei dati strutturati.
