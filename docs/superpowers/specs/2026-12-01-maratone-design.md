# Maratone e voglie nuove

Data: 2026-12-01

## Perché
Il proprietario vuole poter scegliere una serata "maratona" (Il Padrino, Il Signore degli Anelli: tutti i film),
e una domanda "Che voglia hai?" più utile: "Tensione" era la voglia più scelta (49 su 130 in 60 giorni) ma
mescolava azione, gialli e horror; "Sport" la sceglievano in 2.

## Voglie (fatto il 30/11)
Ridere, Rilassarmi, Emozionarmi, Adrenalina, Brivido, Scoprire, Evadere. Le voglie di un titolo si calcolano
nell'app dai generi (tutti i generi TMDB, o il nome del genere della guida), non dagli script dei dati.
Scelte salvate: tensione -> adrenalina + brivido, sport tolto (si sceglie in "Cosa?").

## Maratone
- Approcci considerati: (1) solo saghe complete sulle piattaforme della persona; (2) anche incomplete,
  purché i primi 2 film siano sulle sue piattaforme, indicando dove sono gli altri. **Scelto 2** dal proprietario:
  con la 1 molte saghe famose sparirebbero.
- Dati: le saghe sono le "collection" di TMDB. `scripts/durate.py` legge la saga di ogni film insieme alla
  durata (stessa chiamata), poi `/collection/<id>` per le saghe con film nei cataloghi (rilette ogni 30 giorni).
  Tutto nella cache `data/durate.json` (actions/cache). `scripts/catalogo.py` scrive `public/data/saghe.json`:
  saghe con almeno 2 film usciti e i primi 2 in almeno un catalogo.
- App: "Quanto tempo hai?" ha "🍿 Maratona". Con "Sorprendimi" o "Film" si propongono solo saghe (primi 2 film
  sulle piattaforme della persona); con Serie, Show e Sport vale come "Tutta la sera"; con le altre durate le
  saghe non escono. La saga è un titolo: durata totale, voto medio, generi del primo film; la scheda elenca i film
  in ordine con durata e dove vederli. Vale anche per "Mi sento fortunato".

## Scelte di Claude
Voto medio dei film con voto; numero di voti = il minore dei primi 2; titolo e locandina della collection TMDB
(in italiano); nessuna pagina per Google sulle saghe per ora.
