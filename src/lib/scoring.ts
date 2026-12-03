// ---------- MOTORE DI SCELTA (righe 373–415 dell'app vecchia) ----------
import { AREA, areaOf, areaOk, areeScelte } from "./aree";
import { type CityShows, type Palinsesto, allItems, GIA_INIZIATO, guidaDiStasera, minutiDa, nextTimes, nowHM, oreMin } from "./data";
import { animazioneAdulti, cartoniOk, CHIW, GEN, genHit, genOk, isEssai, MOODW, normUmore, voglie, wantEssai } from "./genres";
import { allSrc, available, has, isFree, SRC } from "./sources";
import { inWatch, serieOf } from "./state";
import type { Item, SerieRef, Stasera } from "./types";

// `why` contiene frammenti HTML con <b>…</b>, uguali a quelli dell'app vecchia.
export type Scored = { it: Item; sc: number; why: string[] };

export const epTxt = (x: SerieRef): string => `S${x.s} E${x.e}`;

// Voto pesato sul numero di voti (come "Mi sento fortunato"): un ★10 da un solo voto vale quasi 6,5.
// Senza numero di voti (titoli della guida TV) si usa il voto com'è.
export const VOTI_PESO = 150, VOTI_MIN = 20;
export const votoPesato = (it: Item): number =>
  !it.v ? 0 : it.vc === undefined ? it.v : (it.v * it.vc + 6.5 * VOTI_PESO) / (it.vc + VOTI_PESO);

// "Quanto tempo hai? Maratona": con "Sorprendimi" o "Film" si propongono solo le saghe, e solo se i primi
// 2 film sono sulle tue piattaforme; per serie, show e sport vale come "Tutta la sera".
// Con le altre durate le saghe non si propongono.
export const maratona = (st: Stasera): boolean => st.tempo==="maratona" && (st.tipo==="tutto" || st.tipo==="film");
export function maratonaOk(it: Item, st: Stasera): boolean {
  if(!it.saga) return !maratona(st);
  return maratona(st) && it.saga.parti.slice(0,2).every(p=>p.k.some(k=>SRC[k] && has(k,st)));
}

// TV di stasera (1/12/2026): un programma che inizia entro TRA_POCO minuti (o è appena iniziato) vale di più,
// perché è la cosa da vedere adesso. Con la popolarità TMDB nella guida (scripts/guida.py) i programmi
// in onda escono primi in circa 4 casi su 10 (prima 6 su 100): vedi docs/superpowers/specs/2026-12-01-tv-stasera.md.
// 3/12/2026: le repliche (serie in TV uscite da più di REPLICA_ANNI anni: Friends, I Simpson...) prendono
// al massimo REPLICA_POP punti di popolarità, altrimenti vincono ogni sera; per tenere la TV a circa 4 su 10
// i punti a chi inizia a breve tornano su (+1,75 / +1).
export const TRA_POCO = 30, TV_ORA = 1.75, TV_DOPO = 1;
export const REPLICA_ANNI = 2, REPLICA_POP = 1;
export const replica = (it: Item, now: Date = new Date()): boolean =>
  !!it.time && it.ty==="serie" && Number(it.y) < now.getFullYear()-REPLICA_ANNI;
// Sport: le partite e le gare importanti valgono di più, le voci generiche della guida meno (1/12/2026).
export function sportPeso(it: Item): number {
  if(it.ty!=="sport") return 0;
  if((it.teams||[]).includes("Italia")) return 3;
  if(/Champions League|Serie A\b|Premier League|Gara F1|Gara MotoGP|Gran Premio/i.test(it.t)) return 2;
  if(/Europa League|Conference League|LaLiga|Liga\b|Bundesliga|Ligue 1|Coppa Italia|NBA|Eurolega|Sei Nazioni|Nations|ATP|WTA/i.test(it.t)) return 1;
  return it.g==="Sport" ? -1 : 0;
}
// Con un'area scelta ("Da dove?"), film e serie di cui non si sa la lingua scendono (non si scartano:
// spesso sono programmi della guida).
export const SENZA_LINGUA = 2;
// D'essai: il voto conta, ma non tanto da proporre sempre lo stesso film (prima (ve-7)*6, senza tetto).
export const ESSAI_PESO = 3, ESSAI_MAX = 3;

export function score(it: Item, st: Stasera, now: Date = new Date()): { sc: number; why: string[] } {
  let sc=0; const why: string[]=[];
  if(it.saga) why.push("è una <b>maratona</b>: "+it.saga.parti.length+" film"+(it.saga.parti.every(p=>p.dur)?", "+oreMin(it.dur||0):""));
  const um=normUmore(st.umore), mm=voglie(it).filter(x=>um.includes(x));
  if(mm.length){sc+=3*mm.length; why.push("hai voglia di <b>"+mm.map(x=>MOODW[x]).join(" e ")+"</b>")}
  if(st.gen.length && it.ty!=="sport" && genOk(it,st)) why.unshift("cercavi <b>"+st.gen.filter(k=>genHit(k,it)).map(k=>k==="essai"?"un film d'essai":GEN[k][0].replace(/^\S+\s/,"").toLowerCase()).join(" o ")+"</b>");
  if(it.w.includes(st.chi)){sc+=2; why.push("va bene da guardare <b>"+CHIW[st.chi]+"</b>")}
  if(st.chi==="famiglia" && it.kids){sc+=2}
  if(it.teams && st.team!=="Nessuna" && it.teams.includes(st.team)){sc+=8; why.unshift("gioca <b>"+st.team+"</b>")}
  sc+=sportPeso(it);
  if(!it.l && (it.ty==="film"||it.ty==="serie") && areeScelte(st).length) sc-=SENZA_LINGUA;
  if(it.time){
    const m=minutiDa(it.time,now);
    if(m>=-TRA_POCO){ sc+=TV_ORA; why.push(m>=0?"è <b>appena iniziato</b> ("+it.time+")":"inizia <b>tra "+(-m)+" minuti</b>, alle "+it.time); }
    else { sc+=TV_DOPO; why.push("inizia alle <b>"+it.time+"</b>"); }
  }
  if(isFree(it)) why.push("è <b>gratis</b>");
  const gl=st.likes[it.g]||0; if(gl){sc+=gl*1.5; if(gl>0) why.push("ti sono piaciuti altri titoli <b>"+it.g.toLowerCase()+"</b>")}
  if(st.disliked.includes(it.t)) sc-=20;
  if(st.seen.includes(it.t)) sc-=4;
  const ve=votoPesato(it);
  if(ve){ sc+=(ve-6.5)*0.8; if(it.v!>=7.8 && ve>=7.3) why.push("ha un voto alto, <b>"+it.v+"</b>"); }
  if(inWatch(st,it)){ sc+=4; why.unshift("è nella tua lista <b>Da vedere</b>"); }
  const sr=serieOf(st,it); if(sr){ sc+=3; why.unshift("la stai seguendo: tocca a <b>"+epTxt(sr)+"</b>"); }
  if(it.pop) sc+=Math.min(replica(it,now)?REPLICA_POP:3,Math.log10(it.pop+1));
  if(wantEssai(st) && isEssai(it) && it.v){ const ve=(it.v*(it.vc||0)+7*300)/((it.vc||0)+300); sc+=Math.min(ESSAI_MAX,(ve-7)*ESSAI_PESO); }
  if(wantEssai(st) && isEssai(it)){ if(allSrc(it).includes("mubi")) why.unshift("è nella selezione di <b>MUBI</b>"); else if(it.vc) why.unshift("è amato dalla critica (<b>"+it.vc+" voti</b>)"); }
  if(it.nuovo){ sc+=1; why.push("è appena uscito"); }
  // "Da dove?": il motivo dell'area si aggiunge solo se c'è posto (se ne mostrano 3).
  const ar=areaOf(it);
  if(ar && why.length<3 && it.ty!=="sport" && it.ty!=="show" && areeScelte(st).includes(ar)) why.push("viene <b>"+AREA[ar].da+"</b>");
  return {sc,why};
}

// `extra`: i titoli dei cataloghi completi (loadCatalogs), che l'app vecchia aggiungeva a C.
export function candidates(
  pal: Palinsesto, st: Stasera, opts: { noTime?: boolean; shows?: CityShows | null; extra?: Item[]; now?: Date } = {},
): Scored[] {
  const tmax=opts.noTime||st.tempo==="maratona"?9999:+st.tempo;
  const shows=opts.shows||null, CIN=pal.cinema;
  const now=opts.now||new Date(), live=guidaDiStasera(pal.data,now);
  // al cinema: solo i film con almeno uno spettacolo che deve ancora iniziare
  const pool = st.tipo==="cinema" ? (shows && shows.sale.length ? CIN.filter(it=>nextTimes(it,shows,nowHM(now)).length) : CIN) : allItems(pal, opts.extra);
  return pool.filter(it=>{
    // programmi della guida: niente quelli già iniziati da un po' o finiti, né quelli di una guida vecchia
    if(it.time && it.ty!=="cinema" && (!live || minutiDa(it.time,now)>GIA_INIZIATO)) return false;
    if(!available(it,st)) return false;
    if(!maratonaOk(it,st)) return false;
    if(st.free && st.tipo!=="cinema" && !isFree(it)) return false;
    if(st.tipo!=="tutto" && it.ty!==st.tipo) return false;
    // lo sport si sceglie in "Cosa?"; in "Sorprendimi" solo le partite della tua squadra
    if(st.tipo==="tutto" && it.ty==="sport" && !(it.teams&&it.teams.includes(st.team))) return false;
    if(it.ty!=="serie" && it.dur && it.dur>tmax) return false;
    // come l'app vecchia: v o pop assenti rendono il confronto falso (undefined<6 === false)
    if(it.cat && ((it.v as number)<6 || (it.pop as number)<4) && st.tipo!=="cinema" && !(wantEssai(st) && isEssai(it))) return false;
    // voti di pochissime persone non bastano (tranne le novità, che i voti non li hanno ancora)
    if(it.vc!==undefined && it.vc<VOTI_MIN && !it.time && !it.nuovo && st.tipo!=="cinema") return false;
    if(it.ty!=="sport" && !genOk(it,st)) return false;
    if(it.ty==="sport" && st.gen.length && st.tipo!=="sport") return false;
    if(it.w.length===1 && it.w[0]==="famiglia" && st.chi!=="famiglia") return false;
    // cartoni per bambini solo in famiglia, a chi li cerca o al cinema (lì i film sono pochi); niente animazione per adulti in famiglia
    if(it.kids && st.chi!=="famiglia" && st.tipo!=="cinema" && !cartoniOk(st)) return false;
    if(st.chi==="famiglia" && animazioneAdulti(it)) return false;
    if(!areaOk(it,st)) return false;
    // i titoli già visti non si propongono più, tranne le serie che si stanno seguendo
    if(st.seen.includes(it.t) && !serieOf(st,it)) return false;
    return true;
  }).map(it=>{
    const x={it,...score(it,st,now)};
    // città senza orari (es. Sondrio): i film sono quelli nelle sale italiane, non per forza vicino a te
    if(st.tipo==="cinema" && st.citta && !(shows && shows.sale.length)) x.why.unshift("non ho gli orari dei cinema di <b>"+st.citta+"</b>: è nelle sale italiane, controlla se lo danno vicino a te");
    return x;
  }).sort((a,b)=>b.sc-a.sc);
}

// "Cosa guardo?": se nulla sta nel tempo disponibile, ripiega ignorando la durata.
export function pickNow(pal: Palinsesto, st: Stasera, shows: CityShows | null, extra: Item[] = []): Scored[] {
  let list=candidates(pal,st,{shows,extra});
  if(!list.length){ list=candidates(pal,st,{noTime:true,shows,extra}); list.forEach(x=>x.why.unshift("è il più adatto, anche se dura <b>più del tempo che hai</b>")); }
  return list;
}

// Varietà: a parità di risposte non si propone a tutti lo stesso titolo. Si rimescolano solo i titoli
// vicini al migliore (entro VARIA_PUNTI dal primo, e comunque i primi VARIA_MIN), con un rumore
// casuale (Gumbel, scala VARIA) che favorisce chi ha il punteggio più alto; gli altri seguono in
// ordine di punteggio. Restano sempre primi, nel loro ordine, la squadra del cuore, le serie che si
// stanno seguendo e i titoli della lista "Da vedere".
export const VARIA = 0.75, VARIA_PUNTI = 1.5, VARIA_MIN = 12;
export function varia(list: Scored[], st: Stasera, random: () => number = Math.random): Scored[] {
  const fisso=(x: Scored)=>!!(serieOf(st,x.it) || inWatch(st,x.it) || (x.it.teams && st.team!=="Nessuna" && x.it.teams.includes(st.team)));
  const gumbel=()=>{ const u=Math.min(Math.max(random(),1e-12),1-1e-12); return -Math.log(-Math.log(u)); };
  const altri=list.filter(x=>!fisso(x));
  const top=altri.length?altri[0].sc:0;
  const n=Math.max(VARIA_MIN, altri.filter(x=>x.sc>=top-VARIA_PUNTI).length);
  const misti=altri.slice(0,n).map(x=>({x,k:x.sc+VARIA*gumbel()})).sort((a,b)=>b.k-a.k).map(y=>y.x);
  return list.filter(fisso).concat(misti, altri.slice(n));
}
