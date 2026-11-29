// @vitest-environment node
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// Pagine "dove vedere [titolo]" (scripts/dove_vedere.py, chiamato da scripts/pagine.py):
// /dove-vedere/<slug>-film-<id>/ e /dove-vedere/<slug>-serie-<id>/, dai cataloghi, dalla guida TV e dai cinema.
const py = process.platform === "win32" ? "python" : "python3";

function sito(dati: Record<string, unknown>, env: Record<string, string> = {}, testo: Record<string, string> = {}) {
  const d = mkdtempSync(join(tmpdir(), "dove-vedere-"));
  cpSync("public/data/meta.json", join(d, "data/meta.json"));
  for (const [p, v] of Object.entries(testo)) writeFileSync(join(d, p), v);
  for (const [p, v] of Object.entries(dati))
    execFileSync(py, ["-c",
      `import json,os,sys;p=sys.argv[1];os.makedirs(os.path.dirname(p),exist_ok=True);json.dump(json.loads(sys.argv[2]),open(p,'w',encoding='utf-8'))`,
      join(d, p), JSON.stringify(v)]);
  const { TMDB_KEY: _, ...senzaChiave } = process.env;
  execFileSync(py, ["-X", "utf8", "scripts/pagine.py", d], { stdio: "ignore", env: { ...senzaChiave, ...env } });
  return d;
}

// [id, tipo 0 film/1 serie, titolo, anno, voto, generi, popolarità, poster, voti, lingua]
const dune = [693134, 0, "Dune - Parte due", "2024", 8.1, [878, 12], 120, "/dune.jpg", 6000, "en"];
const arrival = [329865, 0, "Arrival", "2016", 7.6, [878, 18], 60, "/arrival.jpg", 18000, "en"];
const senzaTrama = [111, 0, "Senza Trama", "2020", 7, [878], 999, "", 500, "en"];
const serie = [693134, 1, "Stessa Chiave", "2019", 8.4, [18], 80, "/serie.jpg", 3000, "en"]; // stesso id di Dune
const mare = [94722, 1, "Mare fuori", "2020", 8.2, [18, 80], 70, "/mare.jpg", 900, "it"];
// senza trama, per avere le sezioni film e serie nelle pagine della piattaforma
const riempi = (tipo: number) => Array.from({ length: 5 }, (_, i) => [900 + i, tipo, `Riempitivo ${tipo}${i}`, "2020", 6, [99], 1, "", 10, "en"]);
const dati = {
  "data/catalogo/netflix.json": { k: "netflix", agg: "2026-11-29", t: [senzaTrama, dune, arrival, serie, mare, ...riempi(0), ...riempi(1)] },
  "data/catalogo/raiplay.json": { k: "raiplay", agg: "2026-11-29", t: [mare, arrival] },
  "data/trame/34.json": { m693134: "Paul Atreides si unisce ai Fremen.", t693134: "Una serie con lo stesso numero." },
  "data/trame/65.json": { m329865: "Una linguista e gli alieni." },
  "data/trame/22.json": { t94722: "Il carcere minorile di Napoli." },
  "data/tv.json": [{ t: "Arrival", ty: "film", s: "rai1", time: "21:25", dur: 116, d: "Alieni.", tmdb: "movie/329865" }],
  "data/oggi.json": { cinema: [{ t: "Film in Sala", d: "Una storia al cinema.", p: "/sala.jpg", g: "Commedia", dur: 100,
    v: 7, vc: 80, y: "2026", uscita: "2026-11-20", pop: 300, tmdb: "movie/555" }] },
  "data/cinema/milano.json": { citta: "Milano", agg: "2026-11-29",
    sale: [{ n: "Cinema Prova", ind: "Via Roma 1", url: "https://example.com/c", f: [{ t: "Film in Sala", o: ["18:30", "21:00"] }] }] },
  "data/cinema/index.json": { agg: "2026-11-29", citta: { milano: { n: "Milano", sale: 1, film: 1 } } },
  "data/cinema/_schede.json": { m693134: { d: "Paul Atreides si unisce a Chani e ai Fremen per vendicare la sua famiglia.",
    cast: ["Timothée Chalamet", "Zendaya"], regia: ["Denis Villeneuve"], dur: 167 } },
};

const d = sito(dati);
const d2 = sito(dati, { DOVE_VEDERE_LIMITE: "2" });
afterAll(() => { for (const x of [d, d2]) rmSync(x, { recursive: true, force: true }); });
const leggi = (base: string, p: string) => readFileSync(join(base, p, "index.html"), "utf8");
const pagine = (base: string) => existsSync(join(base, "dove-vedere"))
  ? readdirSync(join(base, "dove-vedere")).filter((f) => !f.includes(".")) : [];
const ld = (html: string) => JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)![1]);

describe("pagine dove vedere", () => {
  it("una pagina per titolo con trama, film e serie distinti anche con lo stesso id", () => {
    expect(pagine(d).sort()).toEqual(["arrival-film-329865", "dune-parte-due-film-693134", "film-in-sala-film-555",
      "mare-fuori-serie-94722", "stessa-chiave-serie-693134"]);
    const sm = readFileSync(join(d, "sitemap.xml"), "utf8");
    expect(sm).toContain("<loc>https://popcorno.it/dove-vedere/dune-parte-due-film-693134/</loc>");
    expect(sm).toContain("<loc>https://popcorno.it/dove-vedere/</loc>");
    expect(sm).not.toContain("senza-trama");
  });

  it("dice dove vederlo per tipo di offerta, con trama, anno, generi, voto e cast", () => {
    const html = leggi(d, "dove-vedere/dune-parte-due-film-693134");
    expect(html).toContain("<title>Dove vedere Dune - Parte due (2024)");
    expect(html).toContain("<h1>Dove vedere Dune - Parte due</h1>");
    expect(html).toContain("In abbonamento");
    expect(html).toContain('href="/cosa-vedere-su-netflix/"');
    expect(html).toContain("Chani e ai Fremen"); // trama completa dalla scheda TMDB
    expect(html).toContain("2024");
    expect(html).toContain("Fantascienza");
    expect(html).toContain("★ 8.1");
    expect(html).toContain("Timothée Chalamet");
    expect(html).toContain("Denis Villeneuve");
    expect(html).toContain("2 h 47 min");
    expect(html).toContain("non è approvato né certificato da TMDB");
    const mare = leggi(d, "dove-vedere/mare-fuori-serie-94722");
    expect(mare).toContain("Gratis");
    expect(mare).toContain('href="/cosa-vedere-su-raiplay/"');
    expect(mare).toContain("Il carcere minorile di Napoli.");
  });

  it("niente link esterni oltre a TMDB nel contenuto", () => {
    const html = leggi(d, "dove-vedere/dune-parte-due-film-693134");
    const esterni = [...html.matchAll(/href="(https?:[^"]+)"/g)].map((m) => m[1])
      .filter((u) => !u.startsWith("https://popcorno.it/"));
    expect(esterni).toEqual([]);
  });

  it("dati strutturati Movie e TVSeries senza voto aggregato", () => {
    const film = ld(leggi(d, "dove-vedere/dune-parte-due-film-693134"))["@graph"].find((x: { "@type": string }) => x["@type"] === "Movie");
    expect(film.name).toBe("Dune - Parte due");
    expect(film.url).toBe("https://popcorno.it/dove-vedere/dune-parte-due-film-693134/");
    expect(film.image).toBe("https://image.tmdb.org/t/p/w342/dune.jpg");
    expect(film.genre).toEqual(["Fantascienza", "Avventura"]);
    expect(film.actor).toEqual([{ "@type": "Person", name: "Timothée Chalamet" }, { "@type": "Person", name: "Zendaya" }]);
    expect(film.director).toEqual([{ "@type": "Person", name: "Denis Villeneuve" }]);
    expect(film.duration).toBe("PT2H47M");
    expect(film.aggregateRating).toBeUndefined();
    const s = ld(leggi(d, "dove-vedere/mare-fuori-serie-94722"))["@graph"].find((x: { "@type": string }) => x["@type"] === "TVSeries");
    expect(s.name).toBe("Mare fuori");
    expect(s.actor).toBeUndefined();
  });

  it("in TV oggi, dalla guida", () => {
    const html = leggi(d, "dove-vedere/arrival-film-329865");
    expect(html).toContain("In TV oggi");
    expect(html).toContain("Rai 1");
    expect(html).toContain("21:25");
  });

  it("al cinema: pagina anche per il film solo in sala, con i link a città e film in sala", () => {
    const html = leggi(d, "dove-vedere/film-in-sala-film-555");
    expect(html).toContain("Al cinema");
    expect(html).toContain('href="/cinema/milano/"');
    expect(html).toContain('href="/film-al-cinema/film-in-sala/"');
    expect(leggi(d, "film-al-cinema/film-in-sala")).toContain('href="/dove-vedere/film-in-sala-film-555/"');
  });

  it("le pagine delle piattaforme portano alle pagine dei titoli", () => {
    const html = leggi(d, "cosa-vedere-su-netflix");
    expect(html).toContain('href="/dove-vedere/dune-parte-due-film-693134/"');
    expect(html).toContain('href="/dove-vedere/stessa-chiave-serie-693134/"');
    expect(leggi(d, "film-da-vedere-su-netflix")).toContain('href="/dove-vedere/arrival-film-329865/"');
  });

  it("titoli simili con link alle altre pagine", () => {
    const html = leggi(d, "dove-vedere/dune-parte-due-film-693134");
    expect(html).toContain("Titoli simili");
    expect(html).toContain('href="/dove-vedere/arrival-film-329865/"');
  });

  it("indice di tutte le pagine", () => {
    const html = leggi(d, "dove-vedere");
    for (const p of pagine(d)) expect(html).toContain(`href="/dove-vedere/${p}/"`);
  });

  it("con il limite: solo i più popolari (prima i film in sala), e nessun link a pagine che non esistono", () => {
    expect(pagine(d2).sort()).toEqual(["dune-parte-due-film-693134", "film-in-sala-film-555"]);
    for (const base of [d, d2]) {
      const file: string[] = [];
      const giro = (p: string) => { for (const e of readdirSync(p, { withFileTypes: true }))
        e.isDirectory() ? giro(join(p, e.name)) : e.name === "index.html" && file.push(join(p, e.name)); };
      giro(base);
      for (const f of file)
        for (const m of readFileSync(f, "utf8").matchAll(/href="\/dove-vedere\/([^"]*)"/g))
          expect(existsSync(join(base, "dove-vedere", m[1], "index.html")), `${f} -> ${m[1]}`).toBe(true);
    }
    expect(leggi(d2, "cosa-vedere-su-netflix")).not.toContain("/dove-vedere/arrival-film-329865/");
  });
});

// Indirizzi stabili: data/dove-vedere.json (nel workflow public/data/dove-vedere.json, salvato nel repository)
// tiene le pagine gia' pubblicate (chiave m<id>/t<id> -> slug e dati minimi). Una pagina pubblicata non sparisce mai.
describe("indirizzi stabili delle pagine dove vedere", () => {
  const elenco = (base: string) => JSON.parse(readFileSync(join(base, "data", "dove-vedere.json"), "utf8"));
  const pubblicate = {
    m693134: { s: "vecchio-titolo-dune", t: "Vecchio Dune", y: "2024", g: ["Fantascienza"], dal: "2026-11-01" },
    m777: { s: "film-sparito", t: "Film Sparito", y: "2001", g: ["Fantascienza"], p: "/sparito.jpg", dal: "2026-11-01" },
  };
  const schede = { ...(dati["data/cinema/_schede.json"] as object), m777: { d: "Trama in cache del film sparito.", cast: ["Attore Sparito"], agg: "2026-11-01" } };
  const d3 = sito({ ...dati, "data/dove-vedere.json": pubblicate, "data/cinema/_schede.json": schede }, { DOVE_VEDERE_LIMITE: "2" });
  const d4 = sito(dati, { DOVE_VEDERE_NUOVE: "0" });
  afterAll(() => { for (const x of [d3, d4]) rmSync(x, { recursive: true, force: true }); });

  it("la prima esecuzione salva l'elenco delle pagine pubblicate", () => {
    const e = elenco(d);
    expect(Object.keys(e).sort()).toEqual(["m329865", "m555", "m693134", "t693134", "t94722"]);
    expect(e.m693134).toMatchObject({ s: "dune-parte-due", t: "Dune - Parte due", y: "2024" });
    expect(e.m693134.dal).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("un titolo pubblicato tiene il suo indirizzo anche se cambia nome, e conta per primo nel limite", () => {
    expect(pagine(d3).sort()).toEqual(["film-sparito-film-777", "vecchio-titolo-dune-film-693134"]);
    const html = leggi(d3, "dove-vedere/vecchio-titolo-dune-film-693134");
    expect(html).toContain("<h1>Dove vedere Dune - Parte due</h1>");
    expect(html).not.toContain("noindex");
    expect(leggi(d3, "cosa-vedere-su-netflix")).toContain('href="/dove-vedere/vecchio-titolo-dune-film-693134/"');
    const e = elenco(d3);
    expect(e.m693134).toMatchObject({ s: "vecchio-titolo-dune", t: "Dune - Parte due", dal: "2026-11-01" });
    expect(e.m777).toMatchObject({ s: "film-sparito", t: "Film Sparito" });
    expect(Object.keys(e).sort()).toEqual(["m693134", "m777"]);
  });

  it("senza più dati: pagina minima, noindex, fuori dalla sitemap, con trama in cache e titoli simili", () => {
    const html = leggi(d3, "dove-vedere/film-sparito-film-777");
    expect(html).toContain('<meta name="robots" content="noindex, follow">');
    expect(html).toContain("<h1>Dove vedere Film Sparito</h1>");
    expect(html).toContain("Al momento non lo troviamo in streaming né al cinema");
    expect(html).toContain("Trama in cache del film sparito.");
    expect(html).toContain("Attore Sparito");
    expect(html).toContain('href="/dove-vedere/"');
    expect(html).toContain('href="/dove-vedere/vecchio-titolo-dune-film-693134/"');
    const sm = readFileSync(join(d3, "sitemap.xml"), "utf8");
    expect(sm).not.toContain("film-sparito");
    expect(sm).toContain("<loc>https://popcorno.it/dove-vedere/vecchio-titolo-dune-film-693134/</loc>");
    expect(leggi(d3, "dove-vedere")).not.toContain("film-sparito");
  });

  it("con DOVE_VEDERE_NUOVE=0 (pubblicazione da push) non aggiunge titoli", () => {
    expect(pagine(d4)).toEqual([]);
    expect(elenco(d4)).toEqual({});
  });

  it("un elenco illeggibile ferma il generatore invece di ripartire da zero", () => {
    expect(() => sito(dati, {}, { "data/dove-vedere.json": "{rotto" })).toThrow();
  });
});

describe("schede TMDB da rileggere", () => {
  const leggere = (chiavi: string[], cache: object, n: number) => JSON.parse(execFileSync(py, ["-c",
    "import json,sys;sys.path.insert(0,'scripts');import dove_vedere as dv;" +
    "print(json.dumps(dv.da_leggere(json.loads(sys.argv[1]),json.loads(sys.argv[2]),'2026-11-29',int(sys.argv[3]))))",
    JSON.stringify(chiavi), JSON.stringify(cache), String(n)], { encoding: "utf8" }));
  const cache = { m1: { agg: "2026-11-20" }, m2: { agg: "2026-09-01" }, m3: {}, m4: { agg: "2026-10-01" }, m5: { agg: "2026-10-30" } };

  it("prima le mancanti, poi le più vecchie di 30 giorni, nel limite", () => {
    expect(leggere(["m1", "m2", "m3", "m4", "m5", "m6", "m7"], cache, 10)).toEqual(["m6", "m7", "m3", "m2", "m4"]);
    expect(leggere(["m1", "m2", "m3", "m4", "m5", "m6", "m7"], cache, 3)).toEqual(["m6", "m7", "m3"]);
    expect(leggere(["m1", "m5"], cache, 10)).toEqual([]);
  });
});

describe("workflow e pagine dove vedere", () => {
  const wf = readFileSync(".github/workflows/aggiorna.yml", "utf8").replace(/\r\n/g, "\n");
  it("le pagine si fanno prima del salvataggio, che tiene l'elenco delle pagine pubblicate", () => {
    expect(wf.indexOf("run: python3 scripts/pagine.py public")).toBeLessThan(wf.indexOf("name: Salva la guida TV"));
    expect(wf).toMatch(/git add [^\n]*public\/data\/dove-vedere\.json/);
    expect(wf).toContain("DOVE_VEDERE_NUOVE: ${{ github.event_name == 'push' && '0' || '1' }}");
  });
});
