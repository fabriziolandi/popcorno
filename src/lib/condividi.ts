// Condividere una proposta: il testo per WhatsApp e il link alla pagina d'arrivo /proposta/.
// La proposta sta tutta nel link (niente database): funziona anche giorni dopo, e dentro ci sono
// solo dati del titolo (nome, tipo, canale o piattaforma, ora, giorno, id TMDB, locandina, genere).
// Niente preferenze, gusti, città o account di chi condivide.
import { mySrc, SRC } from "./sources";
import type { Item, Stasera } from "./types";

export type Proposta = {
  t: string;
  ty?: string;
  // chiave di SRC: il nome del canale si ricava da qui, non dal link
  s?: string;
  ora?: string;
  // giorno del palinsesto (o della sala), AAAA-MM-GG
  il?: string;
  // id TMDB, "movie/98" o "tv/1399": la trama si legge dai file di /data/trame/
  id?: string;
  // percorso della locandina su image.tmdb.org
  p?: string;
  gen?: string;
  // trama breve, quando il titolo ne ha una (i file di /data/trame/ hanno solo i titoli dei cataloghi)
  d?: string;
};

// Come si è condiviso: va nell'evento `condividi` e nel link (via=…), così si vede da dove arriva chi apre.
export type Canale = "whatsapp" | "nativa" | "copia";
export const CANALI: readonly Canale[] = ["whatsapp", "nativa", "copia"];

export const PAGINA = "/proposta/";
const TIPI = ["film", "serie", "show", "sport", "cinema"];
const MAX_T = 120, MAX_GEN = 40, MAX_D = 140;

const corta = (s: string, n: number) => {
  if (s.length <= n) return s;
  const taglio = s.slice(0, n);
  const sp = taglio.lastIndexOf(" ");
  return (sp > n / 2 ? taglio.slice(0, sp) : taglio).replace(/[\s,.;:]+$/, "") + "…";
};

// Il canale da mostrare: il primo che l'utente ha (come la scheda e il testo da mandare).
const fonte = (it: Item, st: Stasera) => (it.ty === "cinema" ? "cinema" : mySrc(it, st)[0]);

export function propostaDa(it: Item, st: Stasera, giorno: string): Proposta {
  const pr: Proposta = { t: it.t, ty: it.ty };
  const s = fonte(it, st);
  if (s) pr.s = s;
  if (it.time) pr.ora = it.time;
  if (it.time || it.ty === "cinema") pr.il = giorno;
  if (it.tmdb) pr.id = it.tmdb;
  if (it.p) pr.p = it.p;
  if (it.g) pr.gen = it.g;
  if (it.d) pr.d = corta(it.d, MAX_D);
  return leggiProposta(pr as unknown as Record<string, unknown>) ?? { t: it.t.slice(0, MAX_T) };
}

export function linkProposta(pr: Proposta, via: string, origin: string): string {
  const q = new URLSearchParams();
  for (const k of ["t", "ty", "s", "ora", "il", "id", "p", "gen", "d"] as const) if (pr[k]) q.set(k, pr[k]!);
  q.set("da", "condivisione");
  q.set("via", via);
  return origin + PAGINA + "?" + q.toString();
}

// Il router può trasformare "1917" in un numero: tutto torna testo, ripulito.
const testo = (v: unknown, n: number): string =>
  (typeof v === "string" || typeof v === "number" ? String(v) : "")
    .replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, n).trim();

// Rilegge una proposta dal link: ogni campo non valido si scarta, senza titolo non c'è proposta.
export function leggiProposta(q: Record<string, unknown>): Proposta | null {
  const t = testo(q.t, MAX_T);
  if (!t) return null;
  const pr: Proposta = { t };
  const ty = testo(q.ty, 10), s = testo(q.s, 20), ora = testo(q.ora, 5), il = testo(q.il, 10);
  const id = testo(q.id, 20), p = testo(q.p, 80), gen = testo(q.gen, MAX_GEN), d = testo(q.d, MAX_D + 1);
  if (TIPI.includes(ty)) pr.ty = ty;
  if (Object.prototype.hasOwnProperty.call(SRC, s)) pr.s = s;
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(ora)) pr.ora = ora;
  if (/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(il)) pr.il = il;
  if (/^(movie|tv)\/\d{1,9}$/.test(id)) pr.id = id;
  if (/^\/[A-Za-z0-9_-]{1,64}\.(jpg|jpeg|png|webp)$/.test(p)) pr.p = p;
  if (gen) pr.gen = gen;
  if (d) pr.d = d;
  return pr;
}

// Testo da mandare (come shareIt dell'app vecchia, senza il doppio "stasera").
export function testoProposta(it: Item, st: Stasera): string {
  const n = SRC[fonte(it, st)]?.n ?? "";
  const dove = it.ty === "cinema" ? "al cinema" + (st.citta ? " a " + st.citta : "")
    : (it.time ? "alle " + it.time + " su " + n : "su " + n);
  return `Stasera guardiamo «${it.t}» ${dove}? 🍿`;
}

// ---------- QUANDO, sulla pagina d'arrivo ----------
// Ora italiana, qualunque sia il fuso del server o del telefono.
const parti = (d: Date) => {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const v = (k: string) => f.find((x) => x.type === k)!.value;
  return { giorno: `${v("year")}-${v("month")}-${v("day")}`, min: +v("hour") * 60 + +v("minute") };
};

export const giornoRoma = (d: Date): string => parti(d).giorno;

const giornoPrima = (g: string) => {
  const d = new Date(g + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

// Come la guida TV, la serata va fino alle 5 del mattino dopo.
const FINE_SERATA = 5 * 60;

// Il giorno della serata in corso: alle 00:30 è ancora quella di ieri.
export function serataRoma(d: Date): string {
  const p = parti(d);
  return p.min < FINE_SERATA ? giornoPrima(p.giorno) : p.giorno;
}
const data = (g: string) => new Date(g + "T12:00:00Z").toLocaleDateString("it-IT", { day: "numeric", month: "long", timeZone: "UTC" });

// Per quanto si dice "in onda ora" dopo l'inizio (la durata non è nel link).
const IN_ONDA = 120;

export type Quando = { testo: string; passato: boolean };

export function quando(pr: Proposta, now: Date): Quando {
  const nome = pr.s ? SRC[pr.s]?.n : "";
  if (pr.ty === "cinema" || pr.s === "cinema") {
    const oggi = giornoRoma(now);
    return pr.il && pr.il < oggi ? { testo: "Era al cinema il " + data(pr.il), passato: true } : { testo: "Al cinema", passato: false };
  }
  if (!nome) return { testo: "", passato: false };
  if (!pr.ora) return { testo: "Su " + nome, passato: false };
  const [h, m] = pr.ora.split(":").map(Number);
  const inizio = h * 60 + m + (h * 60 + m < FINE_SERATA ? 24 * 60 : 0);
  const ora = pr.ora + " su " + nome;
  const p = parti(now);
  // Prima delle 5 si è ancora nella serata del giorno prima.
  const sera = serataRoma(now);
  const adesso = p.min + (p.min < FINE_SERATA ? 24 * 60 : 0);
  const il = pr.il || sera;
  if (il > sera) return { testo: "Il " + data(il) + " alle " + ora, passato: false };
  if (il === sera) {
    if (adesso < inizio) return { testo: (inizio >= 24 * 60 ? "Stanotte" : h >= 18 ? "Stasera" : "Oggi") + " alle " + ora, passato: false };
    if (adesso - inizio < IN_ONDA) return { testo: `In onda ora su ${nome} (dalle ${pr.ora})`, passato: false };
  }
  return { testo: "Era in onda il " + data(il) + " alle " + ora, passato: true };
}

// Descrizione per l'anteprima del link (og:description).
export function descrizione(pr: Proposta, q: Quando): string {
  const det = [q.testo, pr.gen].filter(Boolean).join(" · ");
  return (det ? det + ". " : "") + "Trova anche tu cosa guardare stasera su Popcorno.";
}
