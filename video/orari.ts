// Gli orari dei cinema di public/data/cinema/ (scripts/cinema.py) per il video del venerdì. Solo Node: fuori dal bundle di Remotion.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { CittaOrari } from "./scegli";

// index.json e i file di servizio (_schede.json, _tmdb.json) non sono città; cartella mancante = nessun orario.
export function leggiOrari(cartella: string): CittaOrari[] {
  if (!existsSync(cartella)) return [];
  return readdirSync(cartella).filter((n) => n.endsWith(".json") && n !== "index.json" && !n.startsWith("_"))
    .map((n) => JSON.parse(readFileSync(join(cartella, n), "utf8")))
    .filter((c) => Array.isArray(c?.sale));
}
