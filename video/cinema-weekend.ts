// Il sabato e la domenica pomeriggio, un post sulla pagina Facebook Popcorno: i film più in sala oggi in Italia
// (dagli orari di public/data/cinema/, letti la mattina da scripts/cinema.py) e il link a popcorno.it/cinema/.
// Stesso token della pagina del Reel (IG_ACCESS_TOKEN, con pages_manage_posts).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { normTitolo, scegliFrase } from "./scegli";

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

// Aperture a rotazione (28/12/2026): la stessa data dà sempre la stessa.
export const APERTURE: ((giorno: string) => string)[] = [
  (g) => `Cosa c'è al cinema oggi? 🍿 Questo ${g} nelle sale italiane i più programmati sono:`,
  (g) => `Pomeriggio al cinema? 🎟️ I film che trovi in più sale questo ${g}:`,
  (g) => `Si esce? 🎬 Ecco cosa danno nei cinema italiani questo ${g}:`,
  (g) => `Il ${g} è fatto per il cinema 🍿 I più programmati di oggi:`,
  (g) => `Indeciso su cosa vedere in sala? 🤔 Questo ${g} vanno forte:`,
];

// Il film "da scoprire": il voto più alto tra quelli in almeno 20 sale, fuori dai più programmati.
export function daScoprire(citta: Citta[], voti: Map<string, number>, esclusi: string[]): string | undefined {
  const conta = new Map<string, number>();
  for (const c of citta) for (const s of Array.isArray(c?.sale) ? c.sale : []) for (const t of new Set(s.f.map((x) => x.t))) conta.set(t, (conta.get(t) ?? 0) + 1);
  const fuori = new Set(esclusi.map(normTitolo));
  return [...conta].filter(([t, n]) => n >= 20 && !fuori.has(normTitolo(t)) && voti.has(normTitolo(t)))
    .sort((a, b) => voti.get(normTitolo(b[0]))! - voti.get(normTitolo(a[0]))! || a[0].localeCompare(b[0]))[0]?.[0];
}

export function testoPost(film: string[], numeroCitta: number, giorno: string, data: string, scoperta?: string): string {
  return [
    scegliFrase(data, "fb-cinema", APERTURE)(giorno),
    "",
    ...film.map((t) => `🎬 ${t}`),
    ...(scoperta ? ["", `💎 Da scoprire: ${scoperta}`] : []),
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
  const data = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
  // I voti TMDB dei film in sala sono in oggi.json (lista "cinema").
  const oggi = resolve(cartella, "../oggi.json");
  const schede: { t: string; v?: number }[] = existsSync(oggi) ? JSON.parse(readFileSync(oggi, "utf8")).cinema || [] : [];
  const voti = new Map(schede.filter((x) => x.v).map((x) => [normTitolo(x.t), x.v!]));
  const scoperta = daScoprire(citta, voti, filmPiuInSala(citta, 4));
  const id = await pubblicaPostPagina({ pagina, token, testo: testoPost(film, citta.length, giorno, data, scoperta), link: LINK });
  console.log(`post del cinema pubblicato sulla pagina Facebook (${id})`);
}
