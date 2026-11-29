// @vitest-environment node
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterAll, describe, expect, it } from "vitest";

// scripts/pagine.py sulla cartella del sito (nel workflow: public), con i nomi dei canali da src/lib/sources.ts
const dir = mkdtempSync(join(tmpdir(), "pagine-"));
cpSync("public/data/tv.json", join(dir, "data/tv.json"));
cpSync("public/data/meta.json", join(dir, "data/meta.json"));
const py = process.platform === "win32" ? "python" : "python3";
execFileSync(py, ["-X", "utf8", "scripts/pagine.py", dir], { stdio: "ignore" });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("pagine per Google", () => {
  it("crea le pagine di stasera e la sitemap", () => {
    for (const p of ["stasera-in-tv", "film-stasera-in-tv", "serie-tv-stasera", "sport-stasera-in-tv", "cinema"])
      expect(existsSync(join(dir, p, "index.html"))).toBe(true);
    const sm = readFileSync(join(dir, "sitemap.xml"), "utf8");
    expect(sm).toContain("<loc>https://popcorno.it/</loc>");
    expect(sm).toContain("<loc>https://popcorno.it/privacy/</loc>");
    expect(sm).toContain("<loc>https://popcorno.it/stasera-in-tv/</loc>");
  });
  it("legge i nomi dei canali da src/lib/sources.ts", () => {
    const html = readFileSync(join(dir, "stasera-in-tv", "index.html"), "utf8");
    expect(html).toMatch(/Rai 1|Canale 5|Italia 1|Rete 4|La7/);
  });
});

// Le città conosciute (scripts/citta.json) hanno sempre la loro pagina, anche nei giorni senza orari:
// un indirizzo già indicizzato da Google non deve diventare 404.
const citta: Record<string, string> = JSON.parse(readFileSync("scripts/citta.json", "utf8"));
const slugs = Object.keys(citta);

describe("pagine dei cinema per ogni città conosciuta", () => {
  it("l'elenco delle città conosciute non è vuoto", () => {
    expect(slugs.length).toBeGreaterThan(50);
    expect(citta.milano).toBe("Milano");
  });

  it("senza orari: ogni città ha la pagina, nella sitemap, con l'avviso", () => {
    const sm = readFileSync(join(dir, "sitemap.xml"), "utf8");
    for (const s of slugs) {
      const f = join(dir, "cinema", s, "index.html");
      expect(existsSync(f), s).toBe(true);
      expect(sm).toContain(`<loc>https://popcorno.it/cinema/${s}/</loc>`);
    }
    const html = readFileSync(join(dir, "cinema", "milano", "index.html"), "utf8");
    expect(html).toContain("Cinema a Milano");
    expect(html).toContain("Oggi non abbiamo gli orari dei cinema di Milano");
    expect(html).not.toContain("noindex");
  });

  it("con orari per una città: quella elenca i film, le altre restano con l'avviso", () => {
    const d2 = mkdtempSync(join(tmpdir(), "pagine-cinema-"));
    try {
      cpSync("public/data/tv.json", join(d2, "data/tv.json"));
      cpSync("public/data/meta.json", join(d2, "data/meta.json"));
      const sala = { n: "Cinema Prova", ind: "Via Roma 1", url: "https://example.com/c", f: [{ t: "Film di Prova", o: ["18:30", "21:00"] }] };
      cpSync(join(dir, "sitemap.xml"), join(d2, "sitemap.xml")); // crea la cartella
      execFileSync(py, ["-c", `import json,os;os.makedirs(r'${join(d2, "data", "cinema")}',exist_ok=True);` +
        `json.dump({"citta":"Milano","agg":"2026-11-09","sale":[${JSON.stringify(sala)}]},open(r'${join(d2, "data", "cinema", "milano.json")}','w'));` +
        `json.dump({"agg":"2026-11-09","citta":{"milano":{"n":"Milano","sale":1,"film":1},"nuovacitta":{"n":"Nuova Città","sale":1,"film":1}}},open(r'${join(d2, "data", "cinema", "index.json")}','w'))`]);
      execFileSync(py, ["-X", "utf8", "scripts/pagine.py", d2], { stdio: "ignore" });
      const mi = readFileSync(join(d2, "cinema", "milano", "index.html"), "utf8");
      expect(mi).toContain("Film di Prova");
      expect(mi).toContain("21:00");
      expect(mi).not.toContain("Oggi non abbiamo gli orari");
      expect(mi).toContain("<title>Programmazione cinema Milano oggi");
      expect(mi).toContain('href="/film-al-cinema/film-di-prova/"');
      expect(mi).toContain("Altre città in Lombardia");
      const film = readFileSync(join(d2, "film-al-cinema", "film-di-prova", "index.html"), "utf8");
      expect(film).toContain("Film di Prova: dove vederlo al cinema oggi");
      expect(film).toContain('href="/cinema/milano/"');
      expect(film).toContain("21:00");
      expect(readFileSync(join(d2, "film-al-cinema", "index.html"), "utf8")).toContain('href="/film-al-cinema/film-di-prova/"');
      expect(readFileSync(join(d2, "sitemap.xml"), "utf8")).toContain("<loc>https://popcorno.it/film-al-cinema/film-di-prova/</loc>");
      const altra = slugs.find((s) => s !== "milano")!;
      expect(readFileSync(join(d2, "cinema", altra, "index.html"), "utf8")).toContain("Oggi non abbiamo gli orari");
      const indice = readFileSync(join(d2, "cinema", "index.html"), "utf8");
      for (const s of slugs) expect(indice).toContain(`href="/cinema/${s}/"`);
    } finally {
      rmSync(d2, { recursive: true, force: true });
    }
  });

  it("spettacoli dopo mezzanotte in fondo alla giornata; la durata stimata non si mostra", () => {
    const d2 = mkdtempSync(join(tmpdir(), "pagine-notte-"));
    try {
      cpSync("public/data/tv.json", join(d2, "data/tv.json"));
      cpSync("public/data/meta.json", join(d2, "data/meta.json"));
      const sala = { n: "Cinema Notte", ind: "Via Roma 1", url: "https://example.com/c", f: [{ t: "Film Notturno", o: ["00:15", "18:30", "21:00"] }] };
      const oggi = { cinema: [{ t: "Film Notturno", d: "Trama.", g: "Dramma", dur: 110, dur_stimata: 1, v: 7, vc: 100, y: "2026", tmdb: "movie/1" }] };
      execFileSync(py, ["-c", `import json,os;os.makedirs(r'${join(d2, "data", "cinema")}',exist_ok=True);` +
        `json.dump(${JSON.stringify(oggi)},open(r'${join(d2, "data", "oggi.json")}','w'));` +
        `json.dump({"citta":"Milano","agg":"2026-11-09","sale":[${JSON.stringify(sala)}]},open(r'${join(d2, "data", "cinema", "milano.json")}','w'));` +
        `json.dump({"agg":"2026-11-09","citta":{"milano":{"n":"Milano","sale":1,"film":1}}},open(r'${join(d2, "data", "cinema", "index.json")}','w'))`]);
      execFileSync(py, ["-X", "utf8", "scripts/pagine.py", d2], { stdio: "ignore" });
      const mi = readFileSync(join(d2, "cinema", "milano", "index.html"), "utf8");
      expect(mi).toContain("Il primo spettacolo è alle 18:30, l&#x27;ultimo alle 00:15.");
      expect(mi).not.toContain("1 h 50 min");
    } finally {
      rmSync(d2, { recursive: true, force: true });
    }
  });

  it("cache TMDB dei film in sala: ignora il formato vecchio (scelte senza la regola dei film recenti)", () => {
    const d2 = mkdtempSync(join(tmpdir(), "pagine-cache-"));
    try {
      cpSync("public/data/tv.json", join(d2, "data/tv.json"));
      cpSync("public/data/meta.json", join(d2, "data/meta.json"));
      const sala = { n: "Cinema Cache", ind: "Via Roma 1", url: "https://example.com/c", f: [{ t: "Film Vecchio", o: ["21:00"] }, { t: "Film Nuovo", o: ["21:00"] }] };
      const s = (t: string) => ({ t, d: `Trama di ${t}.`, p: "", g: "Dramma", dur: 100, v: 7, vc: 100, y: "2026", tmdb: "movie/9" });
      const vecchia = { "film vecchio": s("Omonimo del 1970") };
      const nuova = { v: 2, film: { "film nuovo": { s: s("Film Nuovo giusto"), il: "2026-11-01" } } };
      const scrivi = (cache: unknown, nome: string) => execFileSync(py, ["-c", `import json,os;os.makedirs(r'${join(d2, "data", "cinema")}',exist_ok=True);` +
        `json.dump(${JSON.stringify(cache)},open(r'${join(d2, "data", "cinema", nome)}','w'))`]);
      scrivi({ citta: "Milano", agg: "2026-11-09", sale: [sala] }, "milano.json");
      scrivi({ agg: "2026-11-09", citta: { milano: { n: "Milano", sale: 1, film: 2 } } }, "index.json");
      scrivi(vecchia, "_tmdb.json");
      execFileSync(py, ["-X", "utf8", "scripts/pagine.py", d2], { stdio: "ignore", env: { ...process.env, TMDB_KEY: "" } });
      expect(readFileSync(join(d2, "cinema", "milano", "index.html"), "utf8")).not.toContain("Trama di Omonimo del 1970");
      scrivi(nuova, "_tmdb.json");
      execFileSync(py, ["-X", "utf8", "scripts/pagine.py", d2], { stdio: "ignore", env: { ...process.env, TMDB_KEY: "" } });
      expect(readFileSync(join(d2, "cinema", "milano", "index.html"), "utf8")).toContain("Trama di Film Nuovo giusto");
    } finally {
      rmSync(d2, { recursive: true, force: true });
    }
  });

  it("titolo uguale su TMDB: preferisce il film recente alla vecchia omonimia", () => {
    // Esegue solo nrm() e scegli_tmdb() di scripts/pagine.py (il modulo intero genera il sito).
    const out = execFileSync(py, ["-X", "utf8", "-c", [
      "import ast,re,unicodedata",
      "src=open('scripts/pagine.py',encoding='utf-8').read()",
      "fn=[n for n in ast.parse(src).body if isinstance(n,ast.FunctionDef) and n.name in ('nrm','scegli_tmdb')]",
      "g={'re':re,'unicodedata':unicodedata};exec(compile(ast.Module(body=fn,type_ignores=[]),'p','exec'),g)",
      "res=[{'id':1,'title':'Il Re Leone','release_date':'1994-06-15','vote_count':9000},{'id':2,'title':'Il re leone','release_date':'2026-11-01','vote_count':40},{'id':3,'title':'Altro','release_date':'2026-01-01','vote_count':10}]",
      "print(g['scegli_tmdb']('Il re leone',res,2023)['id'], g['scegli_tmdb']('Il re leone',res[:1],2023)['id'], g['scegli_tmdb']('Nessuno',res,2023))",
    ].join("\n")], { encoding: "utf8" });
    expect(out.trim()).toBe("2 1 None");
  });
});

// Pagine "Cosa vedere su ..." dai cataloghi TMDB (data/catalogo/<chiave>.json, data/trame/<id%100>.json).
describe("pagine dello streaming", () => {
  const d3 = mkdtempSync(join(tmpdir(), "pagine-streaming-"));
  // [id, tipo 0 film/1 serie, titolo, anno, voto, generi, popolarità, poster, voti, lingua]
  const film = Array.from({ length: 8 }, (_, i) => [100 + i, 0, `Film ${i}`, "2024", 7.5, [28], 500 - i, "/p.jpg", 1000, "en"]);
  const sconosciuto = [200, 0, "Titolo Sconosciuto", "2026", 7, [18], 9999, "", 10, "es"];
  const serie = Array.from({ length: 6 }, (_, i) => [300 + i, 1, `Serie ${i}`, "2020", 8, [80], 300 - i, "", 800, "en"]);
  const cartone = [400, 1, "Cartone", "2010", 8, [10762, 16], 99999, "", 900, "en"];
  afterAll(() => rmSync(d3, { recursive: true, force: true }));
  cpSync("public/data/tv.json", join(d3, "data/tv.json"));
  cpSync("public/data/meta.json", join(d3, "data/meta.json"));
  const w = (p: string, v: unknown) => execFileSync(py, ["-c",
    `import json,os,sys;p=sys.argv[1];os.makedirs(os.path.dirname(p),exist_ok=True);json.dump(json.loads(sys.argv[2]),open(p,'w',encoding='utf-8'))`,
    join(d3, p), JSON.stringify(v)]);
  w("data/catalogo/netflix.json", { k: "netflix", agg: "2026-11-12", t: [sconosciuto, cartone, ...film, ...serie] });
  w("data/trame/0.json", { m100: "Una trama di prova." });
  execFileSync(py, ["-X", "utf8", "scripts/pagine.py", d3], { stdio: "ignore" });
  const leggi = (p: string) => readFileSync(join(d3, p, "index.html"), "utf8");

  it("crea indice, pagina della piattaforma, film e serie, nella sitemap", () => {
    const sm = readFileSync(join(d3, "sitemap.xml"), "utf8");
    for (const p of ["streaming", "cosa-vedere-su-netflix", "film-da-vedere-su-netflix", "serie-tv-da-vedere-su-netflix"]) {
      expect(existsSync(join(d3, p, "index.html")), p).toBe(true);
      expect(sm).toContain(`<loc>https://popcorno.it/${p}/</loc>`);
    }
    expect(leggi("streaming")).toContain('href="/cosa-vedere-su-netflix/"');
  });

  it("mette prima i titoli noti, con trama, e in fondo quelli con pochi voti e per bambini", () => {
    const html = leggi("cosa-vedere-su-netflix");
    expect(html).toContain("<title>Cosa vedere su Netflix");
    expect(html).toContain("Una trama di prova.");
    expect(html.indexOf("Film 0")).toBeLessThan(html.indexOf("Titolo Sconosciuto"));
    expect(html.indexOf("Serie 0")).toBeLessThan(html.indexOf("Cartone"));
  });

  it("senza catalogo la pagina resta, con l'avviso", () => {
    const html = leggi("cosa-vedere-su-prime-video");
    expect(html).toContain("Oggi non abbiamo il catalogo di Prime Video");
    expect(existsSync(join(d3, "film-da-vedere-su-prime-video", "index.html"))).toBe(true);
  });
});

// PostHog sulle pagine statiche: solo pagine viste (e uscite), dal nostro relay, con la stessa chiave dell'app.
// Lo script si prova davvero, in una sandbox con window/document finti.
describe("statistiche sulle pagine statiche", () => {
  const analytics = readFileSync("src/lib/analytics.ts", "utf8");
  const KEY = analytics.match(/POSTHOG_KEY = "([^"]+)"/)![1];
  const RELAY = readFileSync("src/lib/posthog-proxy.ts", "utf8").match(/RELAY_PATH = "([^"]+)"/)![1];
  const html = readFileSync(join(dir, "stasera-in-tv", "index.html"), "utf8");
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes("posthog"))!;

  type Init = [string, Record<string, unknown>];
  function esegui(memoria: Record<string, string>, search = "", hostname = "popcorno.it") {
    const inseriti: { src?: string }[] = [];
    const store = {
      getItem: (k: string) => (k in memoria ? memoria[k] : null),
      setItem: (k: string, v: string) => { memoria[k] = v; },
      removeItem: (k: string) => { delete memoria[k]; },
    };
    const sb: Record<string, unknown> = {
      localStorage: store,
      location: { search, hostname },
      URLSearchParams,
      setTimeout: (f: () => void) => f(),
      requestIdleCallback: (f: () => void) => f(),
      addEventListener: (_: string, f: () => void) => f(),
      document: {
        readyState: "loading",
        createElement: () => ({}),
        getElementsByTagName: () => [{ parentNode: { insertBefore: (p: { src?: string }) => inseriti.push(p) } }],
      },
    };
    sb.window = sb;
    runInNewContext(script, sb);
    const ph = sb.posthog as { _i?: Init[] } | undefined;
    return { inseriti, init: ph?._i?.[0] };
  }

  it("ogni pagina generata ha lo script, senza CDN di terzi", () => {
    for (const p of ["stasera-in-tv", "film-stasera-in-tv", "cinema", "cinema/milano", "film-al-cinema", "streaming", "cosa-vedere-su-netflix"]) {
      const h = readFileSync(join(dir, p, "index.html"), "utf8");
      expect(h, p).toContain(KEY);
      expect(h, p).not.toMatch(/https:\/\/[\w.-]*posthog\.com\/static/);
    }
  });

  it("carica PostHog dal relay con la chiave dell'app: solo pagine viste, niente registrazioni né sondaggi", () => {
    const { inseriti, init } = esegui({});
    expect(inseriti.map((s) => s.src)).toEqual([`${RELAY}/static/array.js`]);
    expect(init![0]).toBe(KEY);
    expect(init![1]).toMatchObject({
      api_host: RELAY, ui_host: "https://eu.posthog.com", person_profiles: "always",
      autocapture: false, capture_pageview: true, capture_pageleave: true,
      disable_session_recording: true, disable_surveys: true,
    });
  });

  it("con \"niente statistiche\" non carica nulla", () => {
    const { inseriti, init } = esegui({ "popcorno-no-statistiche": "1" });
    expect(inseriti).toEqual([]);
    expect(init).toBeUndefined();
  });

  it("segna le visite interne come fa l'app", () => {
    const props = (memoria: Record<string, string>, search = "", host = "popcorno.it") => {
      const { init } = esegui(memoria, search, host);
      const chiamate: unknown[] = [];
      (init![1].loaded as (p: unknown) => void)({ setPersonProperties: (x: unknown) => chiamate.push(x) });
      return chiamate;
    };
    expect(props({ "popcorno-interno": "1" })).toEqual([{ $internal_or_test_user: true }]);
    expect(props({})).toEqual([]);
    expect(props({}, "", "localhost")).toEqual([{ $internal_or_test_user: true }]);
    const m: Record<string, string> = {};
    expect(props(m, "?interno=1")).toEqual([{ $internal_or_test_user: true }]);
    expect(m["popcorno-interno"]).toBe("1");
    expect(props(m, "?interno=0")).toEqual([{ $internal_or_test_user: false }]);
    expect(m["popcorno-interno"]).toBeUndefined();
  });
});

// Una pagina per canale: /stasera-in-tv/<canale>/, con una guida di prova fissa.
describe("pagine per canale", () => {
  const d4 = mkdtempSync(join(tmpdir(), "pagine-canali-"));
  afterAll(() => rmSync(d4, { recursive: true, force: true }));
  const tv = [
    { t: "Affari tuoi", ty: "show", s: "rai1", time: "20:35", dur: 55, g: "Intrattenimento", e: "🎤", d: "Intrattenimento in prima serata su Rai 1." },
    { t: "Film Uno", ty: "film", s: "rai1", time: "21:30", dur: 120, g: "Commedia", e: "😂", v: 7.2, vc: 500, y: "2020",
      p: "/uno.jpg", tmdb: "movie/123", d: "Trama del film uno." },
    { t: "Serie Due", ty: "serie", s: "rai1", time: "23:40", dur: 50, g: "Drammatico", e: "🎭", v: 0, vc: 3, y: "2024",
      tmdb: "tv/9", d: "Stagione 1 - Ep. 2. Trama della serie." },
    { t: "Quiz Cinque", ty: "show", s: "c5", time: "21:20", dur: 100, g: "Quiz", e: "❓", d: "Quiz in prima serata su Canale 5." },
    { t: "Film Notte", ty: "film", s: "tv8", time: "00:15", dur: 110, g: "Thriller", e: "😬", v: 6.3, vc: 347, y: "2019", d: "Trama notturna." },
    { t: "GP Prova: Gara F1", ty: "sport", s: "tv8", also: ["now"], time: "21:30", dur: 110, g: "Motori", e: "🏎️", d: "In diretta su TV8 e Sky / NOW." },
    { t: "Serie Sky", ty: "serie", s: "skyatlantic", also: ["skyserie"], time: "21:15", dur: 60, g: "Drammatico", e: "🎭", d: "Trama sky." },
    { t: "Talk Sette", ty: "show", s: "la7", time: "21:15", dur: 120, g: "Intrattenimento", e: "🎤", d: "Intrattenimento in prima serata su La7." },
    { t: "Partita", ty: "sport", s: "now", time: "20:45", dur: 110, g: "Calcio", e: "⚽", d: "In diretta su Sky / NOW." },
  ];
  const w = (p: string, v: unknown) => execFileSync(py, ["-c",
    `import json,os,sys;p=sys.argv[1];os.makedirs(os.path.dirname(p),exist_ok=True);json.dump(json.loads(sys.argv[2]),open(p,'w',encoding='utf-8'),ensure_ascii=False)`,
    join(d4, p), JSON.stringify(v)]);
  w("data/tv.json", tv);
  w("data/meta.json", { data: "2026-11-29", etichetta: "domenica 29 novembre", aggiornato: "29 novembre, 18:20" });
  execFileSync(py, ["-X", "utf8", "scripts/pagine.py", d4], { stdio: "ignore" });
  const leggi = (p: string) => readFileSync(join(d4, p, "index.html"), "utf8");
  const ld = (h: string) => JSON.parse(h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1].replace(/<\\\//g, "</"));
  type Nodo = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const grafo = (p: string) => ld(leggi(p))["@graph"] as Nodo[];
  const sm = () => readFileSync(join(d4, "sitemap.xml"), "utf8");
  const CANALI = ["rai-1", "canale-5", "tv8", "sky-atlantic", "sky-serie"];

  it("crea una pagina per ogni canale con programmi, nella sitemap", () => {
    for (const s of CANALI) {
      expect(existsSync(join(d4, "stasera-in-tv", s, "index.html")), s).toBe(true);
      expect(sm()).toContain(`<loc>https://popcorno.it/stasera-in-tv/${s}/</loc>`);
    }
  });

  it("titolo e descrizione per \"<canale> stasera\" e \"programmi <canale> oggi\"", () => {
    const h = leggi("stasera-in-tv/rai-1");
    expect(h).toContain("<title>Rai 1 stasera: programmi di oggi, domenica 29 novembre | Popcorno</title>");
    expect(h).toMatch(/<meta name="description" content="[^"]*Rai 1[^"]*Film Uno/);
    expect(h).toContain("<h1>Rai 1 stasera – domenica 29 novembre</h1>");
    expect(h).toContain('<link rel="canonical" href="https://popcorno.it/stasera-in-tv/rai-1/">');
    expect(h).not.toContain("noindex");
  });

  it("programmi con orari, prima serata in evidenza, trama e voto dei film", () => {
    const h = leggi("stasera-in-tv/rai-1");
    const prima = h.match(/<h2>In prima serata<\/h2><div class="it prima">([\s\S]*?)<h2>/)![1];
    expect(prima).toContain("Film Uno");
    expect(prima).not.toContain("Affari tuoi");
    expect(h).toContain("Trama del film uno.");
    expect(h).toContain("★ 7.2");
    for (const o of ["20:35", "21:30", "23:40"]) expect(h).toContain(o);
    expect(h).not.toContain("★ 0.0");
    // dopo mezzanotte viene dopo la prima serata
    const t8 = leggi("stasera-in-tv/tv8");
    expect(t8.lastIndexOf("GP Prova")).toBeLessThan(t8.lastIndexOf("Film Notte"));
  });

  it("link agli altri canali e a Stasera in TV", () => {
    const h = leggi("stasera-in-tv/rai-1");
    expect(h).toContain('href="/stasera-in-tv/canale-5/"');
    expect(h).toContain('href="/stasera-in-tv/tv8/"');
    expect(h).toContain('href="/stasera-in-tv/"');
    expect(h).not.toContain('href="/stasera-in-tv/rai-1/"');
  });

  it("il titolo dei canali dello stesso gruppo si legge bene", () => {
    const la7 = leggi("stasera-in-tv/la7");
    expect(la7).toContain("<h2>Stasera sugli altri canali in chiaro</h2>");
    expect(la7).toContain('href="/stasera-in-tv/tv8/"');
    expect(la7).not.toMatch(/canali altri canali/);
    expect(leggi("stasera-in-tv/sky-serie")).toContain("<h2>Stasera sugli altri canali Sky</h2>");
  });

  it("un programma su due canali sta in entrambe le pagine", () => {
    expect(leggi("stasera-in-tv/sky-serie")).toContain("Serie Sky");
    expect(leggi("stasera-in-tv/sky-atlantic")).toContain("Serie Sky");
  });

  it("dati strutturati: BroadcastEvent con Movie e TVSeries, senza campi inventati", () => {
    const ev = grafo("stasera-in-tv/rai-1").filter((x) => x["@type"] === "BroadcastEvent");
    expect(ev).toHaveLength(3);
    const film = ev.find((x) => x.name === "Film Uno")!;
    expect(film.startDate).toBe("2026-11-29T21:30:00+01:00");
    expect(film.publishedOn).toMatchObject({ "@type": "BroadcastService", name: "Rai 1" });
    expect(film.workPerformed).toMatchObject({ "@type": "Movie", name: "Film Uno", description: "Trama del film uno.",
      image: "https://image.tmdb.org/t/p/w342/uno.jpg", sameAs: "https://www.themoviedb.org/movie/123" });
    expect(film.endDate).toBeUndefined();
    expect(film.workPerformed.aggregateRating).toBeUndefined();
    expect(ev.find((x) => x.name === "Serie Due")!.workPerformed["@type"]).toBe("TVSeries");
    expect(ev.find((x) => x.name === "Affari tuoi")!.workPerformed).toBeUndefined();
    const notte = grafo("stasera-in-tv/tv8").find((x) => x.name === "Film Notte")!;
    expect(notte.startDate).toBe("2026-11-30T00:15:00+01:00");
  });

  it("canale senza programmi: pagina noindex fuori dalla sitemap; niente pagine per i servizi senza numero", () => {
    const h = leggi("stasera-in-tv/rete-4");
    expect(h).toContain('<meta name="robots" content="noindex, follow">');
    expect(sm()).not.toContain("/stasera-in-tv/rete-4/");
    expect(existsSync(join(d4, "stasera-in-tv", "sky-now"))).toBe(false);
    expect(sm()).not.toContain("sky-now");
  });

  it("Stasera in TV collega tutte le pagine canale con programmi", () => {
    const h = leggi("stasera-in-tv");
    for (const s of CANALI) expect(h).toContain(`href="/stasera-in-tv/${s}/"`);
    expect(h).not.toContain('href="/stasera-in-tv/rete-4/"');
  });

  it("ogni pagina canale ha titolo e descrizione propri", () => {
    const desc = CANALI.map((s) => leggi(`stasera-in-tv/${s}`).match(/<meta name="description" content="([^"]*)"/)![1]);
    expect(new Set(desc).size).toBe(desc.length);
  });
});
