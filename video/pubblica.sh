#!/usr/bin/env bash
# Video "Stasera in TV" nel workflow: genera il video; se riesce lo mette anche nella scorta del giorno
# (che il workflow salva in cache); se non riesce rimette l'ultimo video buono di oggi, così un giro
# fallito (es. alle 18:20) non toglie dal sito il video delle 15:10. Uscita 1 se la generazione è fallita.
#   bash video/pubblica.sh <cartella scorta>
# VIDEO_OUT: dove va il video (di default public/video). GENERA: il comando che lo genera (per i test).
set -u
scorta="$1"
out="${VIDEO_OUT:-public/video}"
genera="${GENERA:-npx tsx video/genera.ts}"

if bash -c "$genera"; then
  if [ -f "$out/stasera.mp4" ]; then
    mkdir -p "$scorta" && cp "$out/stasera.mp4" "$out/stasera.txt" "$scorta/"
  fi
  exit 0
fi
if [ -f "$scorta/stasera.mp4" ]; then
  mkdir -p "$out" && cp "$scorta/stasera.mp4" "$scorta/stasera.txt" "$out/"
  echo "generazione fallita: rimesso il video buono di prima"
fi
exit 1
