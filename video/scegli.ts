// Video "Stasera in TV" (4/12/2026): dalla guida di oggi il film consigliato in prima serata, 2 alternative
// per voglie diverse e il copione (voce, testo a schermo, didascalia). Solo frasi a modello: niente LLM.
// Vedi docs/superpowers/specs/2026-12-04-video-stasera-design.md
import { MOODW, voglie } from "../src/lib/genres";
import { votoPesato } from "../src/lib/scoring";
import { isFree, SRC } from "../src/lib/sources";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Item } from "../src/lib/types";

export type FilmVideo = { t: string; canale: string; ora: string; voto?: number; dur?: number; voglia: string; perche: string; e: string; c: [string, string]; sale?: number };
// Un file degli orari di public/data/cinema/ (scripts/cinema.py).
export type CittaOrari = { citta: string; sale: { f: { t: string }[] }[] };
// Formati del video (28/12/2026): mercoledì "Che voglia hai?", venerdì "Al cinema questo weekend", gli altri giorni
// "Stasera in TV". Vedi docs/superpowers/specs/2026-12-28-video-formati-design.md
export type Formato = "stasera" | "voglie" | "cinema";
// etichetta: la scritta grande sopra la card; sotto: la seconda riga di gancio e chiusura.
export type Scena = { id: "gancio" | "principale" | "alt1" | "alt2" | "finale"; voce: string; testo: string; sotto?: string; etichetta?: string; film?: FilmVideo };
export type Copione = { data: string; formato: Formato; scene: Scena[]; didascalia: string; hashtag: string };
export type Frase = { voce: string; testo: string; sotto: string };

// La stessa data dà sempre la stessa frase: il video si rigenera più volte al giorno con lo stesso testo.
export function scegliFrase<T>(data: string, chiave: string, frasi: T[]): T {
  let h = 2166136261;
  for (const ch of data + "|" + chiave) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return frasi[h % frasi.length];
}
// 1 = lunedì … 7 = domenica, della data "YYYY-MM-DD" (a mezzogiorno: nessun dubbio di fuso).
export function giornoSettimana(data: string): number {
  return new Date(data + "T12:00:00Z").getUTCDay() || 7;
}

export const GANCI_STASERA: Frase[] = [
  { voce: "Non sai cosa guardare stasera? Te lo dico io.", testo: "Non sai cosa guardare stasera?", sotto: "Te lo dico io" },
  { voce: "Divano pronto? Ecco i film di stasera in TV.", testo: "Divano pronto?", sotto: "Ecco i film di stasera" },
  { voce: "Basta zapping: stasera in TV c'è questo.", testo: "Basta zapping", sotto: "Ecco cosa c'è stasera" },
  { voce: "I film di stasera, scelti tra tutti i canali.", testo: "I film di stasera", sotto: "scelti tra tutti i canali" },
  { voce: "Popcorn pronti? Ti dico cosa vedere stasera.", testo: "Popcorn pronti?", sotto: "Ti dico cosa vedere" },
];
export const FINALI_STASERA: Frase[] = [
  { voce: "Non ti convince? Su popcorno punto it trovi quello giusto per te.", testo: "Non ti convince?", sotto: "trova quello giusto per te" },
  { voce: "Vuoi altro? Su popcorno punto it lo scegli in tre domande.", testo: "Vuoi altro?", sotto: "scegli in tre domande" },
  { voce: "Tutta la guida di stasera, canale per canale, è su popcorno punto it.", testo: "Tutta la guida", sotto: "di stasera, canale per canale" },
  { voce: "Ancora indeciso? Altri film per stasera su popcorno punto it.", testo: "Ancora indeciso?", sotto: "altri film per stasera" },
];
export const APERTURE_STASERA = ["Cosa guardi stasera? 🍿", "Il film di stasera è servito 🍿", "Tre idee per la serata 🎬", "Stasera divano e film? Ecco cosa c'è 📺"];

export const DALLE = "20:30", ALLE = "21:45";
// Hashtag (4/12/2026): fissi, poi canali e film della sera; solo lettere e cifre minuscole, senza accenti.
export const HASHTAG_FISSI = ["#cosaguardare", "#stasera", "#filmdavedere", "#consiglifilm", "#filmintv", "#popcorno"];
export const HASHTAG_MAX = 15, HASHTAG_TITOLO_MAX = 22;
const tag = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
export function hashtag(films: FilmVideo[]): string {
  const titoli = films.map((f) => tag(f.t)).filter((x) => x.length >= 3 && x.length <= HASHTAG_TITOLO_MAX);
  const canali = films.map((f) => tag(f.canale)).filter((x) => x.length >= 2);
  return [...new Set([...HASHTAG_FISSI, ...titoli.map((x) => "#" + x), ...canali.map((x) => "#" + x)])].slice(0, HASHTAG_MAX).join(" ");
}

const adatto = (it: Item) =>
  it.ty === "film" && !it.kids && !!it.time && it.time >= DALLE && it.time <= ALLE && !!SRC[it.s] && !it.t.includes("�");
const punti = (it: Item) => votoPesato(it) + Math.min(3, Math.log10((it.pop || 0) + 1)) + (isFree(it) ? 1 : 0);
const voglia = (it: Item) => voglie(it)[0] || "";

/** Fino a 3 film: il primo è il consigliato, poi 2 alternative con voglie diverse quando possibile. */
export function scegliFilm(items: Item[]): Item[] {
  const ok = items.filter(adatto).sort((a, b) => punti(b) - punti(a));
  const scelti: Item[] = [];
  for (const it of ok) {
    if (scelti.length === 3) break;
    if (scelti.some((x) => x.t === it.t)) continue;
    if (!scelti.length || !scelti.some((x) => voglia(x) === voglia(it))) scelti.push(it);
  }
  for (const it of ok) if (scelti.length < 3 && !scelti.includes(it) && !scelti.some((x) => x.t === it.t)) scelti.push(it);
  return scelti;
}

const oraParlata = (o: string) => { const [h, m] = o.split(":").map(Number); return m ? `${h} e ${m}` : `${h}`; };
const durata = (m: number) => {
  const h = Math.floor(m / 60), r = m % 60;
  const ore = h ? `${h} ${h === 1 ? "ora" : "ore"}` : "";
  return [ore, r ? `${r} minuti` : ""].filter(Boolean).join(" e ");
};
const virgola = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");

function filmVideo(it: Item): FilmVideo {
  const c = (it.c && it.c.length >= 2 ? [it.c[0], it.c[1]] : ["#2f377a", "#151a44"]) as [string, string];
  return { t: it.t, canale: SRC[it.s].n, ora: it.time!, voglia: voglia(it), perche: MOODW[voglia(it)] || "", e: it.e || "🎬", c,
    ...(it.v ? { voto: it.v } : {}), ...(it.dur ? { dur: it.dur } : {}) };
}

export function copioneStasera(pal: { data: string; items: Item[] }): Copione | null {
  const scelti = scegliFilm(pal.items || []);
  if (scelti.length < 2) return null;
  const [p, ...alt] = scelti.map(filmVideo);
  const scene: Scena[] = [{ id: "gancio", ...scegliFrase(pal.data, "gancio", GANCI_STASERA) }];
  const perche = p.voglia ? `perfetto per ${MOODW[p.voglia]}` : "";
  const fatti = [p.voto ? `ha voto ${virgola(p.voto)}` : "", p.dur ? `dura ${durata(p.dur)}` : ""].filter(Boolean).join(" e ");
  scene.push({ id: "principale", film: p, testo: `${p.t} · ${p.ora} su ${p.canale}`,
    voce: `Stasera ti consiglio ${p.t}, alle ${oraParlata(p.ora)} su ${p.canale}.` +
      (fatti ? ` ${fatti[0].toUpperCase()}${fatti.slice(1)}${perche ? `: ${perche}.` : "."}` : perche ? ` ${perche[0].toUpperCase()}${perche.slice(1)}.` : "") });
  alt.forEach((a, i) => scene.push({ id: i ? "alt2" : "alt1", film: a, testo: `${a.t} · ${a.ora} su ${a.canale}`,
    voce: (a.voglia ? `Se vuoi ${MOODW[a.voglia]}: ` : "Oppure: ") + `${a.t}, alle ${oraParlata(a.ora)} su ${a.canale}.` }));
  const fin = scegliFrase(pal.data, "finale", FINALI_STASERA);
  scene.push({ id: "finale", ...fin });
  const righe = [p, ...alt].map((f) => `${f.e} ${f.t} · ${f.ora} · ${f.canale}` + (f.perche ? ` (se vuoi ${f.perche})` : ""));
  const tags = hashtag([p, ...alt]);
  const didascalia = [scegliFrase(pal.data, "apertura", APERTURE_STASERA), "", ...righe, "",
    "Non ti convince? Su popcorno.it trovi quello giusto per te, gratis e senza account: link in bio 👆", "", tags].join("\n");
  return { data: pal.data, formato: "stasera", scene, didascalia, hashtag: tags };
}

export const GANCI_VOGLIE: Frase[] = [
  { voce: "Che voglia hai stasera? Per ogni voglia c'è un film in TV: scegli la tua.", testo: "Che voglia hai stasera?", sotto: "Un film per ogni voglia" },
  { voce: "Stasera cosa ti va? Ho scelto un film in TV per ogni voglia: trova la tua.", testo: "Stasera cosa ti va?", sotto: "Scegli la tua voglia" },
  { voce: "Dimmi che voglia hai e ti dico cosa guardare stasera in TV.", testo: "Dimmi che voglia hai", sotto: "e ti dico cosa guardare" },
];
export const FINALI_VOGLIE: Frase[] = [
  { voce: "Hai un'altra voglia? Fai il quiz su popcorno punto it: tre domande e trovi il film giusto per te.", testo: "Hai un'altra voglia?", sotto: "fai il quiz: 3 domande e trovi il tuo film" },
  { voce: "Nessuna ti somiglia? Su popcorno punto it c'è il quiz: tre domande, gratis e senza account.", testo: "Nessuna ti somiglia?", sotto: "fai il quiz: 3 domande e trovi il tuo film" },
];
const vuoi = (v: string) => `Vuoi ${MOODW[v]}?`;

// Mercoledì: tre film di prima serata con tre voglie diverse; senza tre voglie il formato non c'è (null).
export function copioneVoglie(pal: { data: string; items: Item[] }): Copione | null {
  const scelti: Item[] = [];
  for (const it of (pal.items || []).filter(adatto).sort((a, b) => punti(b) - punti(a))) {
    if (scelti.length === 3) break;
    const v = voglia(it);
    if (v && MOODW[v] && !scelti.some((x) => x.t === it.t || voglia(x) === v)) scelti.push(it);
  }
  if (scelti.length < 3) return null;
  const film = scelti.map(filmVideo);
  const ids = ["principale", "alt1", "alt2"] as const;
  const scene: Scena[] = [{ id: "gancio", ...scegliFrase(pal.data, "gancio", GANCI_VOGLIE) }];
  film.forEach((f, i) => scene.push({ id: ids[i], film: f, etichetta: vuoi(f.voglia), testo: `${f.t} · ${f.ora} su ${f.canale}`,
    voce: `${vuoi(f.voglia)} ${f.t}, alle ${oraParlata(f.ora)} su ${f.canale}.` }));
  scene.push({ id: "finale", ...scegliFrase(pal.data, "finale", FINALI_VOGLIE) });
  const tags = [...new Set([...hashtag(film).split(" ").slice(0, HASHTAG_MAX - 1), "#chevogliahai"])].join(" ");
  const didascalia = [scegliFrase(pal.data, "apertura", ["Che voglia hai stasera? 🍿", "Dimmi che voglia hai 👇", "Una voglia, un film 🎬"]), "",
    ...film.map((f) => `${f.e} ${vuoi(f.voglia)} ${f.t} · ${f.ora} · ${f.canale}`), "",
    "Nessuna fa per te? Fai il quiz su popcorno.it: 3 domande, gratis e senza account. Link in bio 👆", "", tags].join("\n");
  return { data: pal.data, formato: "voglie", scene, didascalia, hashtag: tags };
}

export const normTitolo = tag;

// Gli orari delle città; index.json e i file di servizio (_schede.json, _tmdb.json) non sono città.
export function leggiOrari(cartella: string): CittaOrari[] {
  if (!existsSync(cartella)) return [];
  return readdirSync(cartella).filter((n) => n.endsWith(".json") && n !== "index.json" && !n.startsWith("_"))
    .map((n) => JSON.parse(readFileSync(join(cartella, n), "utf8")))
    .filter((c) => Array.isArray(c?.sale));
}

export const GANCI_CINEMA: Frase[] = [
  { voce: "Cosa vedere al cinema questo weekend? Ecco i film più programmati nelle sale italiane.", testo: "Al cinema questo weekend", sotto: "i film in più sale in Italia" },
  { voce: "Weekend al cinema? Questi sono i film che trovi in più sale in Italia.", testo: "Weekend al cinema?", sotto: "i film in più sale" },
  { voce: "Esci questo weekend? Ecco cosa danno nei cinema italiani.", testo: "Si esce?", sotto: "ecco cosa danno al cinema" },
];
const FINALE_CINEMA: Frase = { voce: "Orari e sale della tua città, aggiornati ogni giorno, su popcorno punto it barra cinema.",
  testo: "Orari della tua città", sotto: "sale e orari aggiornati ogni giorno" };
const inSale = (n: number) => `in ${n} ${n === 1 ? "sala" : "sale"}`;

// Venerdì: i 3 film in più sale (orari di oggi), con la scheda di oggi.json; servono 3 film e 10 città.
export function copioneCinema(pal: { data: string; cinema?: Item[] }, citta: CittaOrari[]): Copione | null {
  const valide = citta.filter((c) => Array.isArray(c?.sale));
  if (valide.length < 10) return null;
  const conta = new Map<string, number>();
  for (const c of valide) for (const s of c.sale) for (const k of new Set((s.f || []).map((x) => normTitolo(x.t)))) conta.set(k, (conta.get(k) ?? 0) + 1);
  const schede = new Map<string, Item>();
  for (const it of pal.cinema || []) if (!schede.has(normTitolo(it.t))) schede.set(normTitolo(it.t), it);
  const primi = [...conta].filter(([k]) => schede.has(k))
    .sort((a, b) => b[1] - a[1] || (schede.get(b[0])!.pop || 0) - (schede.get(a[0])!.pop || 0)).slice(0, 3);
  if (primi.length < 3) return null;
  const film: FilmVideo[] = primi.map(([k, n]) => {
    const it = schede.get(k)!;
    return { t: it.t, canale: "", ora: "", voglia: "", perche: "", e: it.e || "🎬", sale: n,
      c: (it.c && it.c.length >= 2 ? [it.c[0], it.c[1]] : ["#2f377a", "#151a44"]) as [string, string],
      ...(it.v ? { voto: it.v } : {}), ...(it.dur ? { dur: it.dur } : {}) };
  });
  const ids = ["principale", "alt1", "alt2"] as const, prima = ["Il più programmato è", "Poi", "E"];
  const scene: Scena[] = [{ id: "gancio", ...scegliFrase(pal.data, "gancio", GANCI_CINEMA) }];
  film.forEach((f, i) => scene.push({ id: ids[i], film: f, etichetta: i ? "Anche in sala" : "Il più programmato", testo: `${f.t} · ${inSale(f.sale!)}`,
    voce: `${prima[i]} ${f.t}, ${inSale(f.sale!)} in Italia.` + (f.voto ? ` Voto ${virgola(f.voto)}.` : "") }));
  scene.push({ id: "finale", ...FINALE_CINEMA });
  const tags = [...new Set([...HASHTAG_FISSI.filter((x) => x !== "#filmintv" && x !== "#stasera"), "#alcinema", "#filmalcinema", "#weekend",
    ...film.map((f) => "#" + tag(f.t)).filter((x) => x.length >= 4 && x.length <= HASHTAG_TITOLO_MAX + 1)])].slice(0, HASHTAG_MAX).join(" ");
  const didascalia = [scegliFrase(pal.data, "apertura", ["Cosa danno al cinema questo weekend? 🍿", "Weekend al cinema? 🎬", "Si esce? Ecco i film in più sale 🎟️"]), "",
    ...film.map((f) => `${f.e} ${f.t} · ${inSale(f.sale!)}`), "",
    `Orari di oggi in ${valide.length} città su popcorno.it/cinema 👉 link in bio`, "", tags].join("\n");
  return { data: pal.data, formato: "cinema", scene, didascalia, hashtag: tags };
}

// Il copione del giorno: il formato dipende dal giorno della settimana; se mancano i dati, Stasera in TV.
export function copione(pal: { data: string; items: Item[]; cinema?: Item[] }, citta: CittaOrari[] = []): Copione | null {
  const g = giornoSettimana(pal.data);
  return (g === 3 ? copioneVoglie(pal) : g === 5 ? copioneCinema(pal, citta) : null) ?? copioneStasera(pal);
}
