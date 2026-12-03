# Più spazio alla TV di stasera

Data: 2026-12-01

## Perché
Nella prova dell'algoritmo (112 scenari, 29/11) un programma in onda era la proposta principale solo 6 volte su 61.
Misura su 384 profili tipici alle 20:50 (abbonamenti, voglie, con chi, tipo): TV prima nel 6% dei casi,
il miglior programma in onda in media 37°. Causa: i titoli dei cataloghi prendono fino a +3 punti di popolarità
TMDB, i programmi della guida non avevano la popolarità nei dati (0 su 102) e prendevano solo +1.

## Cosa cambia
- Dati: `scripts/guida.py` e i voti dei film in TV (`scripts/tmdb.py`) salvano anche la popolarità TMDB (`pop`).
- Punti (`score` in `src/lib/scoring.ts`): +1,75 a un programma che inizia entro 30 minuti o è appena iniziato,
  +1 se inizia più tardi (dal 3/12, con il tetto alle repliche; 1/12 +1,5 / +1, 2/12 +0,75 / +0,5).
- Repliche: una serie in TV uscita da più di 2 anni prende al massimo 1 punto di popolarità (invece di 3). Il perché dice "inizia tra 10 minuti" o "è appena iniziato".

## Approcci considerati (stime con la popolarità presa dai cataloghi per 34 programmi su 66)
| punti (entro 30 min / più tardi) | TV prima |
|---|---|
| +1 / +1 (solo popolarità) | 41% |
| **+1,5 / +1 (scelto)** | 47% (Netflix 31%, più abbonamenti 41%, solo gratis 59%, Prime + Sky 56%) |
| +2 / +1 | 63% |
| +2,5 / +1,5 | 72% |
Scelto +1,5 / +1: la TV esce prima in circa 4 casi su 10 per chi ha abbonamenti, senza far sparire lo streaming.
Da ricontrollare con i dati veri (popolarità per tutti i programmi con scheda TMDB) e con PostHog.

## Misura con la popolarità vera (2/12/2026)
Guida del 2/12: 82 programmi, 55 con popolarità. 384 profili alle 20:50.
| punti (entro 30 min / più tardi) | TV prima | Netflix | più abbonamenti | solo gratis | Prime + Sky |
|---|---|---|---|---|---|
| +1,5 / +1 (1/12) | 69% | 59% | 63% | 83% | 70% |
| +1 / +1 | 52% | 41% | 49% | 71% | 49% |
| **+0,75 / +0,5 (scelto)** | 39% | 33% | 31% | 57% | 33% |
| +0,5 / +0,5 | 34% | 31% | 31% | 42% | 31% |
| 0 / 0 | 11% | 6% | 6% | 24% | 6% |
Scelto +0,75 / +0,5 con il via dell'utente: circa 4 su 10.
Da guardare: le repliche molto popolari (Friends su Cielo, I Simpson) vincono spesso grazie alla popolarità TMDB.

## Repliche (3/12/2026)
Con +0,75 / +0,5 il 39% veniva quasi tutto da Friends (Cielo, prima in 75 profili) e I Simpson (24).
Tetto alla popolarità delle serie in TV uscite da più di 2 anni (`replica`, REPLICA_POP in scoring.ts):
| tetto repliche, punti TV | TV prima | Netflix | più abbonamenti | solo gratis | Prime + Sky |
|---|---|---|---|---|---|
| nessuno, +0,75 / +0,5 | 39% | 33% | 31% | 57% | 33% |
| 1, +0,75 / +0,5 | 8% | 6% | 6% | 13% | 6% |
| 1, +1,5 / +1 | 34% | 22% | 24% | 59% | 30% |
| **1, +1,75 / +1 (scelto dall'utente)** | 43% | 36% | 32% | 64% | 40% |
| 1, +2 / +1 | 66% | 61% | 60% | 76% | 68% |
Con la scelta vincono soprattutto film (Le ali della libertà, Il diavolo veste Prada); Friends prima in 6 profili.
