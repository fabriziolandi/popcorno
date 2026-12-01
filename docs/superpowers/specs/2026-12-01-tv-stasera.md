# Più spazio alla TV di stasera

Data: 2026-12-01

## Perché
Nella prova dell'algoritmo (112 scenari, 29/11) un programma in onda era la proposta principale solo 6 volte su 61.
Misura su 384 profili tipici alle 20:50 (abbonamenti, voglie, con chi, tipo): TV prima nel 6% dei casi,
il miglior programma in onda in media 37°. Causa: i titoli dei cataloghi prendono fino a +3 punti di popolarità
TMDB, i programmi della guida non avevano la popolarità nei dati (0 su 102) e prendevano solo +1.

## Cosa cambia
- Dati: `scripts/guida.py` e i voti dei film in TV (`scripts/tmdb.py`) salvano anche la popolarità TMDB (`pop`).
- Punti (`score` in `src/lib/scoring.ts`): +1,5 a un programma che inizia entro 30 minuti o è appena iniziato,
  +1 se inizia più tardi (come prima). Il perché dice "inizia tra 10 minuti" o "è appena iniziato".

## Approcci considerati (stime con la popolarità presa dai cataloghi per 34 programmi su 66)
| punti (entro 30 min / più tardi) | TV prima |
|---|---|
| +1 / +1 (solo popolarità) | 41% |
| **+1,5 / +1 (scelto)** | 47% (Netflix 31%, più abbonamenti 41%, solo gratis 59%, Prime + Sky 56%) |
| +2 / +1 | 63% |
| +2,5 / +1,5 | 72% |
Scelto +1,5 / +1: la TV esce prima in circa 4 casi su 10 per chi ha abbonamenti, senza far sparire lo streaming.
Da ricontrollare con i dati veri (popolarità per tutti i programmi con scheda TMDB) e con PostHog.
