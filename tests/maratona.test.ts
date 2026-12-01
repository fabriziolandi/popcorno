// "Quanto tempo hai? 🍿 Maratona" (1/12/2026): si propongono saghe intere, se i primi 2 film sono sulle tue piattaforme.
import { describe, expect, it } from "vitest";
import { fromSaga, oreMin, type Palinsesto, type SagaJson } from "../src/lib/data";
import { lucky } from "../src/lib/lucky";
import { candidates } from "../src/lib/scoring";
import { OD } from "../src/lib/sources";
import { DEFAULT_STATE } from "../src/lib/state";
import type { Item, Stasera } from "../src/lib/types";

const st = (p: Partial<Stasera> = {}): Stasera => ({ ...structuredClone(DEFAULT_STATE), subs: ["prime", "netflix"], ...p });
const pal: Palinsesto = { data: "2026-12-01", etichetta: "", aggiornato: "", fonti: [], items: [], ondemand: [], cinema: [] };
const anelli: SagaJson = { id: 119, n: "Il Signore degli Anelli - La trilogia", p: "/a.jpg", f: [
  [120, "La Compagnia dell'Anello", "2001", 178, 8.4, 25000, [12, 14, 28], 90, ["prime"]],
  [121, "Le due torri", "2002", 179, 8.4, 21000, [12, 14, 28], 80, ["prime", "netflix"]],
  [122, "Il ritorno del re", "2003", 201, 8.5, 24000, [12, 14, 28], 95, ["prime"]],
] };
// Il Padrino: il terzo film su una piattaforma che non hai
const padrino: SagaJson = { id: 230, n: "Il padrino - La trilogia", p: "", f: [
  [238, "Il padrino", "1972", 175, 8.7, 21000, [18, 80], 70, ["paramount", "prime"]],
  [240, "Il padrino - Parte II", "1974", 202, 8.6, 12000, [18, 80], 50, ["prime"]],
  [242, "Il padrino - Parte III", "1990", 162, 7.4, 6000, [18, 80], 30, ["paramount"]],
] };
// Solo il primo film sulle tue piattaforme
const meta: SagaJson = { id: 9, n: "Saga a metà", p: "", f: [
  [1, "Uno", "2010", 100, 8, 5000, [35], 60, ["netflix"]], [2, "Due", "2012", 100, 8, 5000, [35], 60, ["disney"]],
] };
const film: Item = { t: "Un film", ty: "film", s: "netflix", m: [], w: ["solo", "coppia", "amici"], g: "Commedia", gs: [35], v: 8, vc: 5000, pop: 90, dur: 100, cat: 1 };
const serie: Item = { ...film, t: "Una serie", ty: "serie", dur: 50 };
const extra = [anelli, padrino, meta].map((s) => fromSaga(s)!).concat(film, serie);
const titoli = (s: Stasera) => candidates(pal, s, { extra }).map((x) => x.it).filter((it) => !OD.includes(it)).map((it) => it.t);

describe("saga da public/data/saghe.json", () => {
  it("un titolo con durata totale, voto medio e i film in ordine", () => {
    const it = fromSaga(anelli)!;
    expect(it).toMatchObject({ t: "Il Signore degli Anelli - La trilogia", ty: "film", s: "prime", dur: 558, v: 8.4, g: "Avventura", e: "🍿", y: 2001, vc: 21000 });
    expect(it.saga!.parti.map((p) => p.t)).toEqual(["La Compagnia dell'Anello", "Le due torri", "Il ritorno del re"]);
    expect(it.d).toBe("Maratona: 3 film, 9 h 18 min.");
    expect(oreMin(558)).toBe("9 h 18 min");
    expect(oreMin(120)).toBe("2 h");
    expect(oreMin(45)).toBe("45 min");
    for (const [n, t] of [["Il padrino - Collezione", "Il padrino"], ["Apocalisse Z: Collezione", "Apocalisse Z"], ["Mamma, ho... - Collezione", "Mamma, ho..."], ["Toy Story Collection", "Toy Story"]])
      expect(fromSaga({ ...anelli, n })!.t).toBe(t);
  });
  it("righe rotte o meno di 2 film: niente saga", () => {
    expect(fromSaga({ ...anelli, f: anelli.f.slice(0, 1) })).toBeNull();
    expect(fromSaga({ ...anelli, f: [anelli.f[0].slice(0, 5) as never, anelli.f[1]] })).toBeNull();
  });
});

describe("proposte con 🍿 Maratona", () => {
  it("con Sorprendimi o Film solo saghe, se i primi 2 film sono sulle tue piattaforme (anche se manca il terzo)", () => {
    for (const tipo of ["tutto", "film"] as const)
      expect(titoli(st({ tempo: "maratona", tipo })).sort()).toEqual(["Il Signore degli Anelli - La trilogia", "Il padrino - La trilogia"]);
    expect(titoli(st({ tempo: "maratona", subs: ["netflix"] }))).toEqual([]);
  });
  it("con le altre durate le saghe non escono", () => {
    expect(titoli(st({ tempo: "999" }))).toEqual(expect.arrayContaining(["Un film", "Una serie"]));
    expect(titoli(st({ tempo: "999" })).some((t) => /trilogia|metà/.test(t))).toBe(false);
  });
  it("con Serie vale come 'Tutta la sera'", () => {
    expect(titoli(st({ tempo: "maratona", tipo: "serie" }))).toEqual(["Una serie"]);
  });
  it("il perché dice che è una maratona", () => {
    const x = candidates(pal, st({ tempo: "maratona" }), { extra }).find((x) => x.it.saga?.id === 119)!;
    expect(x.why[0]).toBe("è una <b>maratona</b>: 3 film, 9 h 18 min");
  });
  it("Mi sento fortunato: con Maratona una saga, altrimenti mai", () => {
    const f = (s: Stasera) => lucky(extra, s, { now: new Date(2026, 11, 1, 21), palDate: "2026-12-01", skip: new Set(), random: () => 0 })?.it.t;
    expect(f(st({ tempo: "maratona" }))).toMatch(/trilogia/);
    expect(f(st({ tempo: "999" }))).not.toMatch(/trilogia|metà/);
  });
});
