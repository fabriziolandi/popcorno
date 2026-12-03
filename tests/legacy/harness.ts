import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM, VirtualConsole } from "jsdom";

const LEGACY = resolve(__dirname, "index.legacy.html");
const FIXTURES = resolve(__dirname, "..", "fixtures");
// Lo script che in produzione carica data/oggi.js (riga 270 dell'app vecchia) sta su una riga sola.
const isOggiLoader = (line: string): boolean => line.includes("document.write") && line.includes("data/oggi.js");

export type LegacyPalinsesto = {
  items: unknown[];
  etichetta: string;
  aggiornato: string;
  fonti: unknown[];
  data: string;
  ondemand?: unknown[];
  cinema?: unknown[];
};

export const EMPTY_PALINSESTO: LegacyPalinsesto = { items: [], etichetta: "", aggiornato: "", fonti: [], data: "" };

const readFixture = (name: string): any => JSON.parse(readFileSync(resolve(FIXTURES, name), "utf8"));

// Il palinsesto di prova (tests/fixtures/oggi.json), sempre una copia nuova: l'app vecchia lo modifica.
export const fixturePalinsesto = (): LegacyPalinsesto => readFixture("oggi.json");

// File di dati serviti dal finto fetch: percorso dopo "data/" → JSON. Tutto il resto risponde 404.
export type FixtureFiles = Record<string, unknown>;

export const CINEMA_INDEX = {
  agg: "2026-11-07",
  citta: {
    roma: { n: "Roma", sale: 1, film: 2 },
    "forli-cesena": { n: "Forlì", sale: 2, film: 2 },
  },
};
export const SHOWS_FORLI = {
  citta: "Forlì",
  agg: "2026-11-07",
  sale: [
    { n: "Cinema Eliseo", ind: "Viale Bolognesi 14 - Forlì (FC)", url: "https://example.org/eliseo",
      f: [{ t: "Parthenope", o: ["18:00", "21:15"] }, { t: "Il Robot Selvaggio", o: ["16:30"] }] },
    { n: "Cinema Saffi", ind: "Viale Dell'Appennino 480 - Forlì (FC)", url: "https://example.org/saffi",
      f: [{ t: "Parthenope - Versione restaurata", o: ["20:30", "22:40"] }] },
  ],
};

export const defaultFiles = (): FixtureFiles => ({
  "catalogo/netflix.json": readFixture("catalogo-netflix.json"),
  "cinema/index.json": CINEMA_INDEX,
  "cinema/forli-cesena.json": SHOWS_FORLI,
  "trame/93.json": { m976893: "Un addetto alle pulizie dei bagni pubblici di Tokyo." },
});

// Un fetch finto: risponde con il file se l'URL contiene "data/<chiave>", altrimenti 404.
export function fixtureFetch(files: FixtureFiles): (url: string) => Promise<any> {
  return (url: string) => {
    const path = String(url).replace(/^.*?data\//, "").replace(/\?.*$/, "");
    if (Object.prototype.hasOwnProperty.call(files, path)) {
      const body = JSON.parse(JSON.stringify(files[path]));
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
    }
    return Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(new Error("404")) });
  };
}

export type LegacyOpts = { now?: Date; random?: () => number; files?: FixtureFiles };

// Apre l'app vecchia in jsdom. `pal` sostituisce data/oggi.js,
// `stasera` (oggetto o stringa grezza) precompila localStorage.stasera.
// `opts.files` sono i file serviti da fetch (predefinito: nessuno, tutto 404),
// `opts.now` blocca l'orologio (Date e Date.now), `opts.random` sostituisce Math.random.
// Restituisce la window: le funzioni globali (syncLink, candidates, score, lucky…) sono sue proprietà;
// le variabili let/const (st, list, C…) si leggono con window.eval("…").
export function loadLegacy(pal: LegacyPalinsesto = EMPTY_PALINSESTO, stasera?: object | string, opts: LegacyOpts = {}): any {
  const html = readFileSync(LEGACY, "utf8");
  const lines = html.split("\n");
  const at = lines.findIndex(isOggiLoader);
  if (at < 0) throw new Error("harness: script di data/oggi.js non trovato in index.legacy.html");
  lines[at] = `<script>window.PALINSESTO=${JSON.stringify(pal)}</scr` + `ipt>`;
  // Novità rispetto all'app vecchia (src/lib/genres.ts): "Che genere?" guarda tutti i generi TMDB
  // del titolo e l'animazione esce solo se si sceglie "Animazione". La si applica anche qui,
  // così il confronto controlla tutto il resto.
  const GEN_RULES: [string, string][] = [
    ['const genHit = (k,it) => k==="essai" ? isEssai(it) : GEN[k][1].test(it.g);',
      'const genHit = (k,it) => k==="essai" ? isEssai(it) : GEN[k][1].test([it.g,...(it.gs||[]).map(x=>(GT[x]&&GT[x][0])||"")].join(" "));'],
    ["const genOk = it => !st.gen.length || st.gen.some(k=>genHit(k,it));",
      'const genOk = it => !st.gen.length || ((st.gen.includes("animazione") || !((it.gs||[]).includes(16) || /animazione|cartoni/i.test(it.g))) && st.gen.some(k=>genHit(k,it)));'],
  ];
  for (const [from, to] of GEN_RULES) {
    const i = lines.findIndex((l) => l.trim() === from);
    if (i < 0) throw new Error("harness: riga dei generi non trovata in index.legacy.html: " + from);
    lines[i] = to;
  }
  // Novità (src/lib/lucky.ts): 🍀 salta i titoli per bambini se non si guarda in famiglia e non
  // piacciono i cartoni, e rispetta "Film, serie o altro?" e "Che genere?".
  const KIDS_LINE = 'if(it.w.length===1 && it.w[0]==="famiglia" && !kidsOk) continue;';
  const k = lines.findIndex((l) => l.trim() === KIDS_LINE);
  if (k < 0) throw new Error("harness: riga di lucky non trovata in index.legacy.html");
  lines[k] = 'if(it.w.length===1 && it.w[0]==="famiglia" && !kidsOk && !fam) continue; if(st.free && !isFree(it)) continue; if(it.ty!=="serie" && it.dur && it.dur>+st.tempo) continue; if(fam && (animazioneAdulti(it) || !perFamiglia(it))) continue;'
    + ' if(it.kids && !kidsOk && !fam) continue; if(tipoL!=="tutto" && it.ty!==tipoL) continue; if(it.ty!=="sport" && !genOk(it)) continue;';
  // Novità (src/lib/scoring.ts, src/lib/lucky.ts, src/lib/data.ts, src/lib/genres.ts): voto pesato sul
  // numero di voti, niente voti di pochissime persone, cartoni per bambini solo in famiglia e niente
  // animazione per adulti in famiglia, programmi già iniziati o di una guida vecchia esclusi (anche dopo
  // mezzanotte), al cinema solo i film con spettacoli ancora da iniziare, 🍀 che rispetta "Solo gratis",
  // durata e "Con chi?". Si applicano anche qui riga per riga.
  const once = (from: string, to: string, start = 0) => {
    const i = lines.findIndex((l, n) => n >= start && l.trim() === from);
    if (i < 0) throw new Error("harness: riga non trovata in index.legacy.html: " + from);
    lines[i] = to;
    return i;
  };
  const sc = once("function score(it){", [
    'const minSerata=hm=>{const [h,m]=hm.split(/[:.]/).map(Number);return (h<5?h+24:h)*60+m;};',
    'const minutiDa=hm=>minSerata(nowHM())-minSerata(hm);',
    'function guidaDiStasera(){ const d=new Date(), iso=x=>x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2,"0")+"-"+String(x.getDate()).padStart(2,"0"); if(PAL.data===iso(d)) return true; if(d.getHours()>=5) return false; const y=new Date(d.getTime()); y.setDate(y.getDate()-1); return PAL.data===iso(y); }',
    'const votoPesato=it=>!it.v?0:it.vc===undefined?it.v:(it.v*it.vc+6.5*150)/(it.vc+150);',
    'const cartoniOk=()=>st.gen.includes("animazione")||["Animazione","Famiglia","Cartoni","Per bambini"].some(g=>(st.likes[g]||0)>0);',
    'const animazioneAdulti=it=>((it.gs||[]).includes(16)||/animazione|cartoni/i.test(it.g)) && !it.kids;',
    'const perFamiglia=it=>!!it.kids||(!(it.gs||[]).some(x=>[27,53,80,18,10752,10768,9648].includes(x)) && !/horror|thriller|crime|giallo|guerra|dramm|mistero|polizi/i.test(it.g));',
    "const sportPeso=it=>{ if(it.ty!==\"sport\") return 0; if((it.teams||[]).includes(\"Italia\")) return 3;",
    "  if(/Champions League|Serie A\\b|Premier League|Gara F1|Gara MotoGP|Gran Premio/i.test(it.t)) return 2;",
    "  if(/Europa League|Conference League|LaLiga|Liga\\b|Bundesliga|Ligue 1|Coppa Italia|NBA|Eurolega|Sei Nazioni|Nations|ATP|WTA/i.test(it.t)) return 1;",
    "  return it.g===\"Sport\" ? -1 : 0; };",
    "const NON_LATINI=[[0x370,0x3FF],[0x400,0x52F],[0x590,0x6FF],[0x700,0xDFF],[0xE00,0xEFF],[0x1100,0x11FF],[0x3040,0x30FF],[0x3400,0x9FFF],[0xAC00,0xD7AF]];",
    "const titoloLeggibile=t=>![...t].some(c=>{ const n=c.codePointAt(0); return NON_LATINI.some(([a,b])=>n>=a&&n<=b); });",
    "function score(it){",
  ].join("\n"));
  once('if(it.v){ sc+=(it.v-6.5)*0.8; if(it.v>=7.8) why.push("ha un voto alto, <b>"+it.v+"</b>"); }',
    'const ve=votoPesato(it); if(ve){ sc+=(ve-6.5)*0.8; if(it.v>=7.8 && ve>=7.3) why.push("ha un voto alto, <b>"+it.v+"</b>"); }', sc);
  const cd = once("const pool = st.tipo===\"cinema\" ? (SHOWS && SHOWS.sale.length ? CIN.filter(it=>filmShows(it).length) : CIN) : C;",
    'const live=guidaDiStasera(); const pool = st.tipo==="cinema" ? (SHOWS && SHOWS.sale.length ? CIN.filter(it=>nextTimes(it).length) : CIN) : C;', sc);
  once("return pool.filter(it=>{", 'return pool.filter(it=>{ if(it.time && it.ty!=="cinema" && (!live || minutiDa(it.time)>15)) return false;', cd);
  once('if(it.cat && (it.v<6 || it.pop<4) && st.tipo!=="cinema" && !(wantEssai() && isEssai(it))) return false;',
    'if(it.cat && (it.v<6 || it.pop<4) && st.tipo!=="cinema" && !(wantEssai() && isEssai(it))) return false; if(it.vc!==undefined && it.vc<20 && !it.time && !it.nuovo && st.tipo!=="cinema") return false;', cd);
  once('if(it.w.length===1 && it.w[0]==="famiglia" && st.chi!=="famiglia") return false;',
    'if(it.w.length===1 && it.w[0]==="famiglia" && st.chi!=="famiglia") return false; if(it.kids && st.chi!=="famiglia" && st.tipo!=="cinema" && !cartoniOk()) return false; if(st.chi==="famiglia" && animazioneAdulti(it)) return false;', cd);
  once("function nextTimes(it){ const now=nowHM(); return [...new Set(filmShows(it).flatMap(s=>s.o))].filter(o=>o>=now).sort(); }",
    "function nextTimes(it){ const n=minSerata(nowHM()); return [...new Set(filmShows(it).flatMap(s=>s.o))].filter(o=>minSerata(o)>=n).sort((a,b)=>minSerata(a)-minSerata(b)); }");
  // TV di stasera (1/12/2026), come score() in src/lib/scoring.ts: più punti a chi inizia entro mezz'ora.
  once('if(it.time){sc+=1; why.push("inizia alle <b>"+it.time+"</b>")}',
    'if(it.time){ const m=minutiDa(it.time); if(m>=-30){ sc+=1.75; why.push(m>=0?"è <b>appena iniziato</b> ("+it.time+")":"inizia <b>tra "+(-m)+" minuti</b>, alle "+it.time); } else { sc+=1; why.push("inizia alle <b>"+it.time+"</b>"); } }');
  // Repliche (3/12/2026), come score() in src/lib/scoring.ts: le serie in TV uscite da più di 2 anni prendono al massimo 1 punto di popolarità.
  once("if(it.pop) sc+=Math.min(3,Math.log10(it.pop+1));",
    'if(it.pop) sc+=Math.min(it.time && it.ty==="serie" && Number(it.y)<new Date().getFullYear()-2 ? 1 : 3,Math.log10(it.pop+1));');
  // Problemi minori (1/12/2026), come src/lib/scoring.ts e src/lib/data.ts: peso dello sport, d'essai con tetto,
  // avviso per le città senza orari, titoli in alfabeti non latini. (L'area senza lingua: l'app vecchia non ha le aree.)
  once('if(it.teams && st.team!=="Nessuna" && it.teams.includes(st.team)){sc+=8; why.unshift("gioca <b>"+st.team+"</b>")}',
    'if(it.teams && st.team!=="Nessuna" && it.teams.includes(st.team)){sc+=8; why.unshift("gioca <b>"+st.team+"</b>")} sc+=sportPeso(it);');
  once('if(wantEssai() && isEssai(it) && it.v){ const ve=(it.v*(it.vc||0)+7*300)/((it.vc||0)+300); sc+=(ve-7)*6; }',
    'if(wantEssai() && isEssai(it) && it.v){ const ve=(it.v*(it.vc||0)+7*300)/((it.vc||0)+300); sc+=Math.min(3,(ve-7)*3); }');
  once('}).map(it=>({it,...score(it)})).sort((a,b)=>b.sc-a.sc);',
    '}).map(it=>{ const x={it,...score(it)}; if(st.tipo==="cinema" && st.citta && !(SHOWS && SHOWS.sale.length)) x.why.unshift("non ho gli orari dei cinema di <b>"+st.citta+"</b>: è nelle sale italiane, controlla se lo danno vicino a te"); return x; }).sort((a,b)=>b.sc-a.sc);');
  once('const g=GT[gs.find(x=>GT[x])]||["Varie",["relax"],"🎬",["#614385","#516395"]];',
    'if(!titoloLeggibile(t)) return null; const g=GT[gs.find(x=>GT[x])]||["Varie",["relax"],"🎬",["#614385","#516395"]];');
  // Voglie nuove (30/11/2026), come src/lib/genres.ts: lo stesso codice senza i tipi.
  once('umore:[["risate","😂","Ridere"],["emozione","🥹","Emozione"],["tensione","😬","Tensione"],["relax","😌","Relax"],["sport","⚽","Sport"]],', `  umore:[["risate","😂","Ridere"],["relax","😌","Rilassarmi"],["emozione","🥹","Emozionarmi"],["azione","💥","Adrenalina"],
    ["brivido","😱","Brivido"],["scoprire","🧠","Scoprire"],["evadere","🪐","Evadere"]],`);
  once(`const MOODW={risate:"ridere",emozione:"emozionarti",tensione:"un po' di tensione",relax:"rilassarti",sport:"sport"};`, `const MOODW = {risate:"ridere",relax:"rilassarti",emozione:"emozionarti",azione:"adrenalina",
  brivido:"un brivido",scoprire:"scoprire qualcosa",evadere:"evadere dalla realtà"};
// Voglie scelte prima del 30/11/2026: "tensione" è diventata adrenalina + brivido, "sport" si sceglie in "Cosa?".
const VOGLIE_VECCHIE = {tensione:["azione","brivido"]};
// Le voglie valide, nell'ordine della domanda; se le vecchie non lasciano niente, si torna a rilassarsi.
function normUmore(u) {
  const src=Array.isArray(u)?u:[];
  const out=[...new Set(src.flatMap(x=>VOGLIE_VECCHIE[x]||[x]).filter(x=>x in MOODW))];
  return out.length||!src.length?Q.umore.map(q=>q[0]).filter(x=>out.includes(x)):["relax"];
}
// Genere -> voglie. I titoli con più generi TMDB rispondono a tutte le voglie dei loro generi.
const VOGLIE_G = {
  Commedia:["risate","relax"], Animazione:["risate","evadere"], Cartoni:["risate","relax"], Famiglia:["risate","relax"], "Per bambini":["risate","relax"],
  Reality:["relax","risate"], Intrattenimento:["relax","risate"], Quiz:["relax"], "Talk show":["relax"], Lifestyle:["relax"],
  Romantico:["emozione","relax"], Musicale:["emozione","relax"], Musica:["emozione","relax"], Soap:["emozione","relax"], Talent:["emozione","relax"],
  Drammatico:["emozione"], Storico:["scoprire","emozione"], Guerra:["azione","emozione"],
  Azione:["azione"], Avventura:["azione","evadere"], Western:["azione"], Fantascienza:["evadere","azione"], Fantasy:["evadere","emozione"],
  Thriller:["brivido"], Giallo:["brivido"], Crime:["brivido"], Mistero:["brivido"], Horror:["brivido"], Cronaca:["brivido","scoprire"],
  Documentario:["scoprire","relax"], Politica:["scoprire"], "Attualità":["scoprire"],
};
function voglie(it) {
  const nomi=it.gs&&it.gs.length?it.gs.map(x=>GT[x]?.[0]||""):[it.g];
  const v=new Set(nomi.flatMap(n=>VOGLIE_G[n]||[]));
  if(!v.size) it.m.flatMap(x=>VOGLIE_VECCHIE[x]||[x]).forEach(x=>{ if(x in MOODW) v.add(x); });
  return [...v];
}`);
  once('const mm=it.m.filter(x=>st.umore.includes(x));', 'const um=normUmore(st.umore), mm=voglie(it).filter(x=>um.includes(x));');
  once('if(st.tipo==="tutto" && it.ty==="sport" && !st.umore.includes("sport") && !(it.teams&&it.teams.includes(st.team))) return false;', 'if(st.tipo==="tutto" && it.ty==="sport" && !(it.teams&&it.teams.includes(st.team))) return false;');
  once('if(st.umore.length===1 && st.umore[0]==="sport" && it.ty!=="sport") return false;', "");
  once('if(it.ty==="sport" && st.gen.length && !st.umore.includes("sport") && st.tipo!=="sport") return false;', 'if(it.ty==="sport" && st.gen.length && st.tipo!=="sport") return false;');
  once("const KIDG=new Set([16,10751,10762]);", "const KIDG=new Set([10751,10762]);");
  // Durata dalla riga del catalogo (undicesimo campo), come src/lib/data.ts.
  once('const [id,tp,t,y,v,gs,pop,p,vc,l]=r, kind=tp?"tv":"movie", tm=kind+"/"+id;',
    'const [id,tp,t,y,v,gs,pop,p,vc,l,dur]=r, kind=tp?"tv":"movie", tm=kind+"/"+id;');
  once('if(ex){ if(ex.s!==key && !(ex.also||[]).includes(key)) (ex.also=ex.also||[]).push(key); if(!ex.p&&p) ex.p=p; if(!ex.pop) ex.pop=pop; if(ex.vc===undefined) ex.vc=vc||0; if(!ex.l) ex.l=l||""; return null; }',
    'if(ex){ if(ex.s!==key && !(ex.also||[]).includes(key)) (ex.also=ex.also||[]).push(key); if(!ex.p&&p) ex.p=p; if(!ex.pop) ex.pop=pop; if(ex.vc===undefined) ex.vc=vc||0; if(!ex.l) ex.l=l||""; if(!ex.dur&&dur) ex.dur=dur; return null; }');
  once('const it={t,ty:tp?"serie":"film",s:key,dur:0,m:g[1],w:kids?["famiglia","coppia","amici"]:(["Horror","Thriller","Crime"].includes(g[0])?["solo","coppia"]:["solo","coppia","amici"]),g:g[0],e:g[2],c:g[3],d:"",v,vc:vc||0,l:l||"",gs,y,p,pop,tmdb:tm,cat:1};',
    'const it={t,ty:tp?"serie":"film",s:key,dur:dur||0,m:g[1],w:kids?["famiglia","coppia","amici"]:(["Horror","Thriller","Crime"].includes(g[0])?["solo","coppia"]:["solo","coppia","amici"]),g:g[0],e:g[2],c:g[3],d:"",v,vc:vc||0,l:l||"",gs,y,p,pop,tmdb:tm,cat:1};');
  once("const kids=gs.some(x=>KIDG.has(x)) && !gs.includes(27) && !gs.includes(53);",
    "const kids=gs.some(x=>KIDG.has(x)) && !gs.some(x=>[27,53,80,10768].includes(x));");
  const lk = once("const now=nowHM(), live=PAL.data===iso;", "const live=guidaDiStasera();");
  once('const kidsOk=(st.likes["Animazione"]||0)>0||(st.likes["Famiglia"]||0)>0||(st.likes["Cartoni"]||0)>0;',
    'const kidsOk=cartoniOk(), fam=st.chi==="famiglia", tipoL=st.tipo==="cinema"?"film":st.tipo;', lk);
  once("if(it.time){ if(!live) continue; const [hh,mm]=it.time.split(\":\").map(Number); const late=hh<5; if(!late && it.time<now && (Date.now()-new Date(d.getFullYear(),d.getMonth(),d.getDate(),hh,mm))>15*60000) continue; }",
    "if(it.time && (!live || minutiDa(it.time)>15)) continue;", lk);
  once("const ve = it.v ? (it.vc!==undefined ? (it.v*it.vc+6.5*150)/(it.vc+150) : it.v) : 0;   // voto pesato sul numero di voti",
    "const ve = votoPesato(it);", lk);
  once('if(it.nuovo){ sc+=1; why.push("è una <b>novità</b>"); }',
    'if(it.nuovo){ sc+=1; why.push("è una <b>novità</b>"); } if(fam && it.kids){ sc+=3; why.push("va bene da guardare <b>in famiglia</b>"); }', lk);
  // Novità: abbonamenti TIMvision, Crunchyroll e discovery+ (src/lib/sources.ts).
  const SUBS_FROM = 'paramount:{n:"Paramount+"}, mubi:{n:"MUBI"}';
  const j = lines.findIndex((l) => l.includes(SUBS_FROM));
  if (j < 0) throw new Error("harness: elenco delle fonti non trovato in index.legacy.html");
  lines[j] = lines[j].replace(SUBS_FROM, 'paramount:{n:"Paramount+"}, timvision:{n:"TIMvision"}, crunchyroll:{n:"Crunchyroll"}, discovery:{n:"discovery+"}, mubi:{n:"MUBI"}');
  const patched = lines.join("\n");
  const dom = new JSDOM(patched, {
    url: "https://popcorno.it/",
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole: new VirtualConsole(), // niente rumore su stderr
    beforeParse(window) {
      const w = window as any;
      if (stasera !== undefined) {
        window.localStorage.setItem("stasera", typeof stasera === "string" ? stasera : JSON.stringify(stasera));
      }
      w.fetch = fixtureFetch(opts.files || {});
      w.scrollTo = () => {};
      if (opts.random) w.Math.random = opts.random;
      if (opts.now) {
        const fixed = opts.now.getTime();
        const RealDate = w.Date as DateConstructor;
        class FixedDate extends RealDate {
          constructor(...a: any[]) {
            if (a.length) super(...(a as [any])); else super(fixed);
          }
          static now() { return fixed; }
        }
        w.Date = FixedDate;
      }
    },
  });
  return dom.window;
}

// Lascia finire i fetch asincroni dell'app vecchia (cataloghi, orari dei cinema).
export async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
}

// "Mi sento fortunato" dell'app vecchia: lancia lucky() e legge la scelta da `list`,
// controllando che il titolo mostrato in #res sia lo stesso.
export function legacyLucky(w: any): { it: any; sc: number; why: string[] } | null {
  w.lucky();
  const list = w.eval("list");
  if (!list.length) return null;
  const shown = w.document.querySelector("#res .title")?.textContent;
  if (shown !== list[0].it.t) throw new Error(`harness: #res mostra "${shown}", list ha "${list[0].it.t}"`);
  return JSON.parse(JSON.stringify(list[0]));
}
