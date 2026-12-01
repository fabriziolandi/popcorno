// ---------- DATI: palinsesto, cataloghi, trame, orari dei cinema (righe 592–663 dell'app vecchia, senza DOM) ----------
import { GT, perBambini } from "./genres";
import { OD, SRC } from "./sources";
import type { Item, Stasera } from "./types";

export type Palinsesto = {
  data: string; etichetta: string; aggiornato: string; fonti: string[];
  items: Item[]; ondemand: Item[]; cinema: Item[];
};

// Forma di data/cinema/<slug>.json e di data/cinema/index.json (scripts/cinema.py).
export type CityShows = {
  citta: string; agg?: string;
  sale: { n: string; ind: string; url: string; f: { t: string; o: string[] }[] }[];
};
export type CinemaIndex = { agg?: string; citta: Record<string, { n: string; sale?: number; film?: number }> };
export type FilmShow = { n: string; ind: string; url: string; o: string[] };

// Riga di data/catalogo/<k>.json: [id, tipo (0 film, 1 serie), titolo, anno, voto, generi, popolarità, poster, numero voti, lingua,
// durata in minuti (per le serie un episodio; 0 o assente se non si sa)].
export type CatalogRow = [number, number, string, number, number, number[], number, string, number, string, number?];

const pad = (n: number) => String(n).padStart(2, "0");
export const nowHM = (d: Date = new Date()): string => pad(d.getHours()) + ":" + pad(d.getMinutes());
export const isoDay = (d: Date = new Date()): string => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());

// Minuti dall'inizio della giornata TV: le ore prima delle 5 contano come dopo mezzanotte (01:00 = 25:00).
export const minSerata = (hm: string): number => { const [h, m] = hm.split(/[:.]/).map(Number); return (h < 5 ? h + 24 : h) * 60 + m; };
// Da quanti minuti è iniziato un programma delle `hm` (negativo se deve ancora iniziare).
export const minutiDa = (hm: string, d: Date = new Date()): number => minSerata(nowHM(d)) - minSerata(hm);
// La guida è quella di stasera: dello stesso giorno o, prima delle 5, di quello prima.
export function guidaDiStasera(palDate: string, d: Date = new Date()): boolean {
  if (palDate === isoDay(d)) return true;
  if (d.getHours() >= 5) return false;
  const ieri = new Date(d); ieri.setDate(ieri.getDate() - 1);
  return palDate === isoDay(ieri);
}
// Un programma della guida si propone ancora se è iniziato da non più di questi minuti.
export const GIA_INIZIATO = 15;

// Come DV() dell'app vecchia.
export const dataVersion = (pal: Palinsesto | null): string => "v=" + encodeURIComponent((pal && pal.aggiornato) || "0");

// Tutti i titoli fuori dalle sale (C dell'app vecchia): palinsesto, on demand (o i 3 di ripiego), cataloghi.
export const allItems = (pal: Palinsesto, extra: Item[] = []): Item[] =>
  pal.items.concat(pal.ondemand && pal.ondemand.length ? pal.ondemand : OD, extra);

// Stato della pagina, come le variabili globali dell'app vecchia; si azzera a ogni loadPalinsesto.
let version = "v=0";
let byTmdb = new Map<string, Item>();
let catCount = 0;
let plotCache: Record<number, Record<string, string>> = {};
let cindex: CinemaIndex | null = null;

const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);

export async function loadPalinsesto(): Promise<Palinsesto> {
  let raw: any = null;
  try {
    const r = await fetch(`/data/oggi.json?t=${Math.floor(Date.now() / 600000)}`);
    if (r.ok) raw = await r.json();
  } catch { /* come senza data/oggi.js: palinsesto vuoto */ }
  raw = raw && typeof raw === "object" ? raw : {};
  const pal: Palinsesto = {
    data: raw.data || "", etichetta: raw.etichetta || "", aggiornato: raw.aggiornato || "", fonti: arr<string>(raw.fonti),
    items: arr<Item>(raw.items), ondemand: arr<Item>(raw.ondemand), cinema: arr<Item>(raw.cinema),
  };
  version = dataVersion(pal);
  byTmdb = new Map();
  allItems(pal).concat(pal.cinema).forEach((it) => { if (it.tmdb) byTmdb.set(it.tmdb, it); });
  catCount = 0;
  plotCache = {};
  cindex = null;
  return pal;
}

// Titoli letti dai cataloghi finora (somma delle righe, come catCount dell'app vecchia).
export const catalogCount = (): number => catCount;

// Titoli scritti in alfabeti che non si leggono in Italia (devanagari, cinese, giapponese, coreano, arabo,
// ebraico, thai, cirillico, greco...): nei cataloghi TMDB sono il 3% e non si propongono.
const NON_LATINI: [number, number][] = [[0x370,0x3FF],[0x400,0x52F],[0x590,0x6FF],[0x700,0xDFF],[0xE00,0xEFF],[0x1100,0x11FF],[0x3040,0x30FF],[0x3400,0x9FFF],[0xAC00,0xD7AF]];
export const titoloLeggibile = (t: string): boolean => ![...t].some((c) => { const n = c.codePointAt(0)!; return NON_LATINI.some(([a, b]) => n >= a && n <= b); });

// Un titolo dal catalogo `key`. Se il titolo c'è già (stesso tmdb) lo arricchisce e restituisce null.
// Un titolo che non si legge (titoloLeggibile) restituisce null.
export function fromRow(key: string, r: CatalogRow): Item | null {
  const [id,tp,t,y,v,gs,pop,p,vc,l,dur]=r, kind=tp?"tv":"movie", tm=kind+"/"+id;
  const ex=byTmdb.get(tm);
  if(ex){ if(ex.s!==key && !(ex.also||[]).includes(key)) (ex.also=ex.also||[]).push(key); if(!ex.p&&p) ex.p=p; if(!ex.pop) ex.pop=pop; if(ex.vc===undefined) ex.vc=vc||0; if(!ex.l) ex.l=l||""; if(!ex.dur&&dur) ex.dur=dur; return null; }
  if(!titoloLeggibile(t)) return null;
  const g=GT[gs.find(x=>GT[x])!]||["Varie",["relax"],"🎬",["#614385","#516395"]];
  const kids=perBambini(gs);
  const it: Item={t,ty:tp?"serie":"film",s:key,dur:dur||0,m:g[1],w:kids?["famiglia","coppia","amici"]:(["Horror","Thriller","Crime"].includes(g[0])?["solo","coppia"]:["solo","coppia","amici"]),g:g[0],e:g[2],c:g[3],d:"",v,vc:vc||0,l:l||"",gs,y,p,pop,tmdb:tm,cat:1};
  if(kids) it.kids=1;
  byTmdb.set(tm,it); return it;
}

// Saghe per le maratone (public/data/saghe.json, da scripts/durate.py): una riga di film è
// [id, titolo, anno, durata, voto, numero voti, generi, popolarità, piattaforme].
export type SagaRow = [number, string, string, number, number, number, number[], number, string[]];
export type SagaJson = { id: number; n: string; p: string; f: SagaRow[] };
export const oreMin = (m: number): string => (m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + String(m % 60).padStart(2, "0") + " min" : "") : m + " min");
export function fromSaga(s: SagaJson): Item | null {
  const f=s.f.filter(x=>Array.isArray(x)&&x.length>=9);
  if(f.length<2 || !f[0][8].length) return null;
  const gs=f[0][6]||[], g=GT[gs.find(x=>GT[x])!]||["Varie",["relax"],"🎬",["#614385","#516395"]];
  const kids=perBambini(gs), dur=f.reduce((a,x)=>a+(x[3]||0),0), voti=f.filter(x=>x[4]);
  // "Il padrino - Collezione" -> "Il padrino" (nomi delle collection TMDB in italiano)
  const t=s.n.replace(/\s*[-–:]?\s*\b(la )?(collezione|collection|raccolta)\s*$/i,"").trim()||s.n;
  const it: Item={t,ty:"film",s:f[0][8][0],also:f[0][8].slice(1),dur,m:g[1],
    w:kids?["famiglia","coppia","amici"]:(["Horror","Thriller","Crime"].includes(g[0])?["solo","coppia"]:["solo","coppia","amici"]),
    g:g[0],e:"🍿",c:g[3],d:"Maratona: "+f.length+" film"+(f.every(x=>x[3])?", "+oreMin(dur):"")+".",
    v:voti.length?Math.round(voti.reduce((a,x)=>a+x[4],0)/voti.length*10)/10:0,vc:Math.min(f[0][5]||0,f[1][5]||0),
    pop:Math.max(...f.map(x=>x[7]||0)),gs,y:+f[0][2]||undefined,p:s.p||"",cat:1,
    saga:{id:s.id,parti:f.map(x=>({t:x[1],y:x[2],dur:x[3]||0,k:x[8]||[]}))}};
  if(kids) it.kids=1;
  return it;
}

// Cataloghi completi: le piattaforme gratuite senza canale (tranne Samsung) e gli abbonamenti (tranne DAZN).
// Un catalogo che manca o non si legge si salta. Restituisce i titoli nuovi, nell'ordine dell'app vecchia.
export async function loadCatalogs(st: Stasera): Promise<Item[]> {
  const keys=Object.keys(SRC).filter(k=>(SRC[k].free && !SRC[k].lcn && k!=="samsung") || (!SRC[k].free && !SRC[k].via && !SRC[k].sala && k!=="dazn" && st.subs.includes(k)));
  const out: Item[]=[];
  for(const k of keys){
    try{
      const r=await fetch(`/data/catalogo/${k}.json?${version}`); if(!r.ok) continue;
      const j=await r.json();
      for(const row of j.t){ const it=fromRow(k,row); if(it) out.push(it); }
      catCount+=j.t.length;
    }catch{ /* catalogo illeggibile: come oggi, si va avanti */ }
  }
  try{
    const r=await fetch(`/data/saghe.json?${version}`);
    if(r.ok){ const j=await r.json(); for(const s of arr<SagaJson>(j&&j.s)){ const it=fromSaga(s); if(it) out.push(it); } }
  }catch{ /* senza saghe: niente maratone */ }
  return out;
}

// Trama da data/trame/<id%100>.json; se manca, "Film del 2021." / "Serie." come oggi.
export async function loadPlot(it: Item): Promise<string> {
  if(!it.tmdb) return it.d || "";
  return (await loadPlotText(it.tmdb))||(it.ty==="film"?"Film":"Serie")+(it.y?" del "+it.y:"")+".";
}

// Solo la trama vera dai file di /data/trame/ ("" se non c'è), senza il segnaposto di loadPlot.
export async function loadPlotText(tmdb: string): Promise<string> {
  const [kind,id]=tmdb.split("/"); const k=(kind==="tv"?"t":"m")+id, b=(+id)%100;
  try{
    if(!plotCache[b]){ const r=await fetch(`/data/trame/${b}.json?${version}`); if(!r.ok) throw new Error(String(r.status)); plotCache[b]=await r.json(); }
  }catch{ plotCache[b]={}; }
  return plotCache[b][k]||"";
}

// ---------- ORARI DEI CINEMA (movieplayer.it, aggiornati ogni mattina) ----------
export const nrm = (s: string | null | undefined): string =>
  (s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();

export async function loadCinemaIndex(): Promise<CinemaIndex | null> {
  if(cindex) return cindex;
  try{ const r=await fetch(`/data/cinema/index.json?${version}`); if(!r.ok) throw new Error(String(r.status)); cindex=await r.json(); }
  catch{ return null; }
  return cindex;
}

export async function loadCityShows(citta: string): Promise<CityShows | null> {
  const idx=await loadCinemaIndex(); if(!idx) return null;
  if(!citta) return null;
  const want=nrm(citta);
  const slug=Object.keys(idx.citta).find(k=>nrm(idx.citta[k].n)===want||nrm(k)===want);
  if(!slug) return null;
  try{ const r=await fetch(`/data/cinema/${slug}.json?${version}`); if(!r.ok) throw new Error(String(r.status)); return await r.json(); }
  catch{ return null; }
}

export function sameFilm(a: string, b: string): boolean { const x=nrm(a), y=nrm(b); if(!x||!y) return false; if(x===y) return true; const s=x.length<y.length?x:y, l=x.length<y.length?y:x; return s.length>=6 && (l.startsWith(s+" ")||l.startsWith(s)); }

export function filmShows(it: Item, shows: CityShows | null): FilmShow[] {
  if(!shows) return [];
  const out: FilmShow[]=[]; for(const s of shows.sale){ const f=s.f.find(f=>sameFilm(f.t,it.t)); if(f) out.push({n:s.n,ind:s.ind,url:s.url,o:f.o}); }
  return out;
}

export function nextTimes(it: Item, shows: CityShows | null, now: string = nowHM()): string[] {
  const n=minSerata(now);
  // dopo mezzanotte gli spettacoli della sera prima sono passati (minSerata conta 00:30 come 24:30)
  return [...new Set(filmShows(it,shows).flatMap(s=>s.o))].filter(o=>minSerata(o)>=n).sort((a,b)=>minSerata(a)-minSerata(b));
}

// Come findRef dell'app vecchia: prima per tmdb (byTmdb: palinsesto e sale, a parità vince l'ultimo;
// poi i cataloghi), poi per titolo in tutti i titoli e nelle sale.
export function findRef(ref: { t: string; tmdb?: string }, pal: Palinsesto | null, extra: Item[] = []): Item | null {
  if(!pal) return null;
  const base=allItems(pal).concat(pal.cinema);
  if(ref.tmdb){
    let hit: Item | undefined; for(const it of base) if(it.tmdb===ref.tmdb) hit=it;
    hit=hit||extra.find(it=>it.tmdb===ref.tmdb);
    if(hit) return hit;
  }
  return allItems(pal, extra).concat(pal.cinema).find(x=>x.t===ref.t) || null;
}
