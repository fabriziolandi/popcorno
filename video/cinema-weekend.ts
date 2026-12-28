// Il sabato e la domenica pomeriggio, un post sulla pagina Facebook Popcorno: i film più in sala oggi in Italia
// (dagli orari di public/data/cinema/, letti la mattina da scripts/cinema.py) e il link a popcorno.it/cinema/.
// Stesso token della pagina del Reel (IG_ACCESS_TOKEN, con pages_manage_posts).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://graph.facebook.com/v22.0";
export const LINK = "https://popcorno.it/cinema/";

type Citta = { citta: string; sale: { f: { t: string }[] }[] };

// I titoli proiettati nel maggior numero di sale, in tutte le città insieme.
// Nella cartella ci sono anche file di servizio senza sale (_schede.json, _tmdb.json): si saltano.
export function filmPiuInSala(citta: Citta[], quanti = 4): string[] {
  const conta = new Map<string, number>();
  for (const c of citta) for (const s of Array.isArray(c?.sale) ? c.sale : []) for (const t of new Set(s.f.map((x) => x.t))) conta.set(t, (conta.get(t) ?? 0) + 1);
  return [...conta].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, quanti).map(([t]) => t);
}

export function testoPost(film: string[], numeroCitta: number, giorno: string): string {
  return [
    `Cosa c'è al cinema oggi? 🍿 Questo ${giorno} nelle sale italiane i più programmati sono:`,
    "",
    ...film.map((t) => `🎬 ${t}`),
    "",
    `Film, trame e orari dei cinema di oggi in ${numeroCitta} città 👉 ${LINK}`,
  ].join("\n");
}

export async function pubblicaPostPagina(o: { pagina: string; token: string; testo: string; link: string }, f: typeof fetch = fetch): Promise<string> {
  const r = await f(`${API}/${o.pagina}/feed`, {
    method: "POST",
    body: new URLSearchParams({ message: o.testo, link: o.link, access_token: o.token }),
  });
  const testo = await r.text();
  if (!r.ok) throw new Error(`Facebook: risposta ${r.status} ${testo.slice(0, 300)}`);
  return String(JSON.parse(testo).id);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pagina = process.env.FB_PAGE_ID, token = process.env.IG_ACCESS_TOKEN;
  if (!pagina || !token) {
    console.log("niente post del cinema: mancano FB_PAGE_ID o IG_ACCESS_TOKEN");
    process.exit(0);
  }
  const cartella = resolve(fileURLToPath(import.meta.url), "../../public/data/cinema");
  const file = existsSync(cartella) ? readdirSync(cartella).filter((n) => n.endsWith(".json") && n !== "index.json" && !n.startsWith("_")) : [];
  const citta = file.map((n) => JSON.parse(readFileSync(resolve(cartella, n), "utf8")) as Citta).filter((c) => Array.isArray(c?.sale));
  const film = filmPiuInSala(citta);
  if (film.length < 3) {
    console.log("niente post del cinema: oggi mancano gli orari");
    process.exit(0);
  }
  const giorno = new Intl.DateTimeFormat("it-IT", { weekday: "long", timeZone: "Europe/Rome" }).format(new Date());
  const id = await pubblicaPostPagina({ pagina, token, testo: testoPost(film, citta.length, giorno), link: LINK });
  console.log(`post del cinema pubblicato sulla pagina Facebook (${id})`);
}
