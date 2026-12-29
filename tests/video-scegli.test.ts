// Video "Stasera in TV" (4/12/2026): scelta dei film e copione. Vedi docs/superpowers/specs/2026-12-04-video-stasera-design.md
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Item } from "../src/lib/types";
import { leggiOrari } from "../video/orari";
import { copione, copioneStasera, copioneVoglie, normTitolo, FINALI_STASERA, GANCI_STASERA, giornoSettimana, scegliFilm, scegliFrase } from "../video/scegli";

const film = (t: string, time: string, p: Partial<Item> = {}): Item =>
  ({ t, ty: "film", s: "iris", time, m: [], w: ["solo", "coppia"], g: "Drammatico", gs: [18], v: 7.5, vc: 2000, pop: 10, dur: 120, e: "🎬", c: ["#111111", "#222222"], ...p });
const COMMEDIA = { g: "Commedia", gs: [35] }, AZIONE = { g: "Azione", gs: [28] };
const pal = (items: Item[]) => ({ data: "2026-12-04", items });
const parole = (s: string) => s.split(/\s+/).filter(Boolean).length;

describe("scegliFilm", () => {
  it("solo film di prima serata (20:30-21:45), niente serie, cartoni o titoli rotti", () => {
    const l = scegliFilm([
      film("Presto", "20:29"), film("Inizio", "20:30"), film("Fine", "21:45", COMMEDIA), film("Tardi", "21:46"),
      film("Notte", "00:10"), film("Serie", "21:00", { ty: "serie" }), film("Cartone", "21:00", { kids: 1 }),
      film("Cos'� l'amore?", "21:00"),
    ]).map((x) => x.t);
    expect(l.sort()).toEqual(["Fine", "Inizio"]);
  });
  it("a parità di voto vince il canale gratis", () => {
    expect(scegliFilm([film("Sky", "21:00", { s: "skycin1" }), film("Iris", "21:00")])[0].t).toBe("Iris");
  });
  it("al massimo 3; le alternative hanno voglie diverse dal principale quando possibile", () => {
    const l = scegliFilm([
      film("Dramma 1", "21:00", { v: 8.5 }), film("Dramma 2", "21:00", { v: 8.4 }),
      film("Risate", "21:00", { ...COMMEDIA, v: 7 }), film("Botte", "21:00", { ...AZIONE, v: 6.8 }),
    ]).map((x) => x.t);
    expect(l).toEqual(["Dramma 1", "Risate", "Botte"]);
  });
  it("se non ci sono voglie diverse si accetta la stessa", () => {
    expect(scegliFilm([film("A", "21:00", { v: 8 }), film("B", "21:00", { v: 7 })]).map((x) => x.t)).toEqual(["A", "B"]);
  });
});

describe("copione", () => {
  it("con meno di 2 film: niente video", () => {
    expect(copione(pal([film("Solo", "21:00")]))).toBeNull();
    expect(copione(pal([]))).toBeNull();
  });
  it("scene nell'ordine giusto: 5 con 3 film, 4 con 2", () => {
    const tre = copione(pal([film("A", "21:00"), film("B", "21:00", COMMEDIA), film("C", "21:00", AZIONE)]))!;
    expect(tre.scene.map((s) => s.id)).toEqual(["gancio", "principale", "alt1", "alt2", "finale"]);
    const due = copione(pal([film("A", "21:00"), film("B", "21:00", COMMEDIA)]))!;
    expect(due.scene.map((s) => s.id)).toEqual(["gancio", "principale", "alt1", "finale"]);
  });
  it("il principale dice titolo, canale, ora, voto e durata", () => {
    const c = copione(pal([film("Le ali della libertà", "21:13", { v: 8.7, dur: 167 }), film("B", "21:00", COMMEDIA)]))!;
    const p = c.scene[1];
    expect(p.voce).toContain("Le ali della libertà");
    expect(p.voce).toContain("alle 21 e 13 su Iris");
    expect(p.voce).toContain("voto 8,7");
    expect(p.voce).toContain("2 ore e 47 minuti");
    expect(p.film).toMatchObject({ t: "Le ali della libertà", canale: "Iris", ora: "21:13", voto: 8.7, dur: 167, perche: "emozionarti" });
    expect(copione(pal([film("Tonda", "21:00", { v: 8.7 }), film("B", "21:00", COMMEDIA)]))!.scene[1].voce).toContain("alle 21 su Iris");
  });
  it("senza voto o durata non dice voto 0 né 0 minuti", () => {
    const p = copione(pal([film("X", "21:00", { v: 0, dur: 0, pop: 100 }), film("B", "21:00", { ...COMMEDIA, v: 0 })]))!.scene[1];
    expect(p.voce).not.toMatch(/voto|minuti|ore/);
    expect(p.film?.voto).toBeUndefined();
    expect(p.film?.dur).toBeUndefined();
  });
  it("le alternative dicono la voglia e l'orario", () => {
    const c = copione(pal([film("A", "21:00"), film("Risate", "21:20", COMMEDIA)]))!;
    expect(c.scene[2].voce).toBe("Se vuoi ridere: Risate, alle 21 e 20 su Iris.");
  });
  it("la didascalia ha i titoli, 'link in bio' (nei post i link non si cliccano) e gli hashtag", () => {
    const c = copione(pal([film("A", "21:00"), film("B", "21:15", COMMEDIA), film("C", "21:30", { ...AZIONE, s: "rai4" })]))!;
    const d = c.didascalia;
    for (const x of ["A · 21:00 · Iris", "B · 21:15 · Iris", "C · 21:30 · Rai 4"]) expect(d).toContain(x);
    expect(d).toContain("link in bio");
    expect(d).not.toContain("https://");
    expect(d.trim().split(String.fromCharCode(10)).at(-1)).toBe(c.hashtag);
  });
  it("hashtag: fissi, dei canali e dei film con titolo corto, senza accenti né doppioni, al massimo 15", () => {
    const c = copione(pal([film("Le ali della libertà", "21:13"), film("Fuga in Normandia", "21:20", { ...COMMEDIA, s: "rai3" }),
      film("Harry Potter e l'ordine della fenice", "21:23", { ...AZIONE, s: "i1" })]))!;
    const h = c.hashtag.split(" ");
    for (const x of ["#cosaguardare", "#stasera", "#filmdavedere", "#consiglifilm", "#filmintv", "#popcorno",
      "#iris", "#rai3", "#italia1", "#lealidellaliberta", "#fugainnormandia"]) expect(h).toContain(x);
    expect(h.some((x) => x.startsWith("#harrypotter"))).toBe(false);
    expect(new Set(h).size).toBe(h.length);
    expect(h.length).toBeLessThanOrEqual(15);
    expect(h.every((x) => /^#[a-z0-9]+$/.test(x))).toBe(true);
  });
  it("con la guida vera la voce dura tra 22 e 32 secondi", () => {
    const vera = JSON.parse(readFileSync("tests/fixtures/oggi-video.json", "utf8"));
    const c = copione(vera)!;
    expect(c).not.toBeNull();
    // edge-tts it-IT-DiegoNeural a +12% legge circa 2,5 parole al secondo (misura del 4/12)
    const sec = c.scene.reduce((a, s) => a + parole(s.voce), 0) / 2.5;
    expect(sec).toBeGreaterThan(22);
    expect(sec).toBeLessThan(32);
  });
});

describe("frasi a rotazione e formato (28/12/2026)", () => {
  const SETTE = ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"];
  const tre = [film("A", "21:00"), film("B", "21:00", COMMEDIA), film("C", "21:00", AZIONE)];
  it("scegliFrase: stessa data e chiave, stessa frase; in una settimana almeno 2 frasi diverse", () => {
    const f = ["a", "b", "c"];
    expect(scegliFrase("2026-12-28", "gancio", f)).toBe(scegliFrase("2026-12-28", "gancio", f));
    expect(new Set(SETTE.map((d) => scegliFrase(d, "gancio", f))).size).toBeGreaterThanOrEqual(2);
  });
  it("giornoSettimana: 1 lunedì … 7 domenica", () => {
    expect(giornoSettimana("2026-12-28")).toBe(1);
    expect(giornoSettimana("2026-12-30")).toBe(3);
    expect(giornoSettimana("2027-01-01")).toBe(5);
    expect(giornoSettimana("2027-01-03")).toBe(7);
  });
  it("Stasera in TV: formato 'stasera', gancio e chiusura dalle raccolte, che cambiano nei giorni", () => {
    const c = copioneStasera({ data: "2026-12-28", items: tre })!;
    expect(c.formato).toBe("stasera");
    expect(GANCI_STASERA.map((g) => g.testo)).toContain(c.scene[0].testo);
    expect(FINALI_STASERA.map((g) => g.voce)).toContain(c.scene.at(-1)!.voce);
    expect(new Set(SETTE.map((d) => copioneStasera({ data: d, items: tre })!.scene[0].testo)).size).toBeGreaterThanOrEqual(2);
    expect(GANCI_STASERA.length).toBeGreaterThanOrEqual(5);
    expect(FINALI_STASERA.length).toBeGreaterThanOrEqual(4);
  });
});

describe("mercoledì: Che voglia hai?", () => {
  const tre = [film("A", "21:00"), film("B", "21:10", COMMEDIA), film("C", "21:20", AZIONE)];
  it("tre voglie diverse: formato 'voglie', un'etichetta 'Vuoi …?' per film", () => {
    const c = copione({ data: "2026-12-30", items: tre })!;
    expect(c.formato).toBe("voglie");
    const film3 = c.scene.filter((s) => s.film);
    expect(film3).toHaveLength(3);
    expect(film3.every((s) => /^Vuoi .+\?$/.test(s.etichetta!))).toBe(true);
    expect(new Set(film3.map((s) => s.etichetta)).size).toBe(3);
    expect(film3.find((s) => s.film!.t === "B")!.voce).toBe("Vuoi ridere? B, alle 21 e 10 su Iris.");
    expect(c.didascalia).toContain("Vuoi ridere? B · 21:10 · Iris");
    expect(c.hashtag).toContain("#chevogliahai");
    expect(c.scene.at(-1)!.sotto).toContain("quiz");
  });
  it("con due voglie sole torna Stasera in TV", () => {
    expect(copione({ data: "2026-12-30", items: [film("A", "21:00"), film("A2", "21:00"), film("B", "21:00", COMMEDIA)] })!.formato).toBe("stasera");
  });
  it("gli altri giorni resta Stasera in TV", () => {
    expect(copione({ data: "2026-12-29", items: tre })!.formato).toBe("stasera");
  });
});

describe("venerdì: Al cinema questo weekend", () => {
  const cin = (t: string, p: Partial<Item> = {}): Item => ({ ...film(t, ""), ty: "cinema", s: "cinema", ...p });
  const schede = [cin("Dune: Parte Tre", { v: 8.1, e: "🏜️" }), cin("Avengers: Doomsday", { pop: 900 }), cin("Wicked"), cin("Rara")];
  const sale = (t: string, n: number) => Array.from({ length: n }, () => ({ f: [{ t }] }));
  const citta = (n = 10) => Array.from({ length: n }, (_, i) => ({ citta: "C" + i, sale: i ? [] : [] as { f: { t: string }[] }[] }));
  const orari = (n = 10) => {
    const c = citta(n);
    c[0].sale = [...sale("DUNE - PARTE TRE", 12), ...sale("Avengers: Doomsday", 10), ...sale("Wicked", 8), ...sale("Rara", 1)];
    return c;
  };
  const tv = [film("A", "21:00"), film("B", "21:00", COMMEDIA)];
  it("i 3 film in più sale, con il titolo della scheda e il numero di sale", () => {
    const c = copione({ data: "2027-01-01", items: tv, cinema: schede }, [...orari(), { m1: { d: "x" } } as never])!;
    expect(c.formato).toBe("cinema");
    const f = c.scene.filter((s) => s.film).map((s) => s.film!);
    expect(f.map((x) => [x.t, x.sale])).toEqual([["Dune: Parte Tre", 12], ["Avengers: Doomsday", 10], ["Wicked", 8]]);
    expect(c.scene[1].voce).toContain("in 12 sale");
    expect(c.didascalia).toContain("🏜️ Dune: Parte Tre · in 12 sale");
    expect(c.didascalia).toContain("10 città");
    expect(c.didascalia).toContain("popcorno.it/cinema");
    expect(c.hashtag).toContain("#alcinema");
  });
  it("con meno di 10 città o senza orari torna Stasera in TV", () => {
    expect(copione({ data: "2027-01-01", items: tv, cinema: schede }, orari(9))!.formato).toBe("stasera");
    expect(copione({ data: "2027-01-01", items: tv, cinema: schede }, [])!.formato).toBe("stasera");
    expect(copione({ data: "2027-01-01", items: tv, cinema: schede })!.formato).toBe("stasera");
  });
  it("normTitolo: minuscole, senza accenti né punteggiatura", () => {
    expect(normTitolo("DUNE - PARTE TRE")).toBe(normTitolo("Dune: Parte Tre"));
    expect(normTitolo("Perché sì")).toBe("perchesi");
  });
  it("leggiOrari: salta index.json e i file di servizio; cartella mancante = nessun orario", () => {
    const dir = mkdtempSync(join(tmpdir(), "orari-"));
    writeFileSync(join(dir, "roma.json"), JSON.stringify({ citta: "Roma", sale: [] }));
    writeFileSync(join(dir, "index.json"), JSON.stringify({ citta: {} }));
    writeFileSync(join(dir, "_schede.json"), JSON.stringify({ m1: {} }));
    expect(leggiOrari(dir).map((c) => c.citta)).toEqual(["Roma"]);
    expect(leggiOrari(join(dir, "manca"))).toEqual([]);
  });
});
