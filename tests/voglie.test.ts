// "Che voglia hai?" dal 30/11/2026: sette voglie calcolate dai generi del titolo; le scelte vecchie si convertono.
import { describe, expect, it } from "vitest";
import { normUmore, voglie } from "../src/lib/genres";
import { candidates, score } from "../src/lib/scoring";
import { DEFAULT_STATE, loadState } from "../src/lib/state";
import { OD } from "../src/lib/sources";
import type { Palinsesto } from "../src/lib/data";
import type { Item, Stasera } from "../src/lib/types";

const st = (p: Partial<Stasera> = {}): Stasera => ({ ...structuredClone(DEFAULT_STATE), ...p });
const base = (t: string, p: Partial<Item> = {}): Item =>
  ({ t, ty: "film", s: "raiplay", m: ["relax"], w: ["solo", "coppia", "amici"], g: "Commedia", v: 7, vc: 500, pop: 50, cat: 1, ...p });
const pal: Palinsesto = { data: "2026-11-30", etichetta: "", aggiornato: "", fonti: [], items: [], ondemand: [], cinema: [] };
const primo = (s: Stasera, extra: Item[]) => candidates(pal, s, { extra }).filter((x) => !OD.includes(x.it))[0]?.it.t;

describe("scelte salvate prima del cambio", () => {
  it("tensione diventa adrenalina e brivido; sport sparisce; se non resta niente, rilassarsi", () => {
    expect(normUmore(["tensione"])).toEqual(["azione", "brivido"]);
    expect(normUmore(["risate", "tensione", "sport"])).toEqual(["risate", "azione", "brivido"]);
    expect(normUmore(["sport"])).toEqual(["relax"]);
    expect(normUmore(["evadere", "scoprire", "relax"])).toEqual(["relax", "scoprire", "evadere"]);
    expect(normUmore([])).toEqual([]);
    expect(normUmore(undefined)).toEqual([]);
  });

  it("loadState converte le voglie salvate sul telefono", () => {
    const mem = new Map([["stasera", JSON.stringify({ umore: ["sport", "tensione"] })]]);
    const storage = { getItem: (k: string) => mem.get(k) ?? null } as Storage;
    expect(loadState(storage).umore).toEqual(["azione", "brivido"]);
  });
});

describe("voglie di un titolo", () => {
  it("dai generi TMDB: tutti, non solo il primo", () => {
    expect(voglie(base("Dune", { gs: [878, 12], g: "Fantascienza" })).sort()).toEqual(["azione", "evadere"]);
    expect(voglie(base("Il padrino", { gs: [18, 80], g: "Drammatico" })).sort()).toEqual(["brivido", "emozione"]);
  });
  it("guida TV senza generi TMDB: dal nome del genere", () => {
    expect(voglie(base("Ulisse", { g: "Documentario", gs: undefined })).sort()).toEqual(["relax", "scoprire"]);
    expect(voglie(base("Chi l'ha visto?", { g: "Cronaca", gs: undefined })).sort()).toEqual(["brivido", "scoprire"]);
  });
  it("genere sconosciuto: si convertono le voglie scritte nei dati", () => {
    expect(voglie(base("X", { g: "Motori", gs: undefined, m: ["tensione"] })).sort()).toEqual(["azione", "brivido"]);
    expect(voglie(base("Y", { g: "Calcio", ty: "sport", gs: undefined, m: ["sport"] }))).toEqual([]);
  });
});

describe("proposte", () => {
  const azione = base("Fast", { gs: [28], g: "Azione" });
  const thriller = base("Giallo", { gs: [53, 9648], g: "Thriller" });
  const doc = base("Pianeta", { gs: [99], g: "Documentario" });
  const fantasy = base("Anelli", { gs: [14, 12], g: "Fantasy" });

  it("ogni voglia porta in cima i suoi titoli", () => {
    const tutti = [azione, thriller, doc, fantasy];
    expect(primo(st({ umore: ["brivido"] }), tutti)).toBe("Giallo");
    expect(primo(st({ umore: ["azione"] }), tutti)).toBe("Fast");
    expect(primo(st({ umore: ["scoprire"] }), tutti)).toBe("Pianeta");
    expect(primo(st({ umore: ["evadere"] }), tutti)).toBe("Anelli");
  });

  it("il perché usa le parole nuove; le voglie vecchie ancora salvate funzionano", () => {
    expect(score(thriller, st({ umore: ["brivido"] })).why).toContain("hai voglia di <b>un brivido</b>");
    expect(score(thriller, st({ umore: ["tensione"] })).why).toContain("hai voglia di <b>un brivido</b>");
  });

  it("in Sorprendimi lo sport c'è solo se gioca la tua squadra; con 'Cosa? Sport' sempre", () => {
    const partita = base("Roma-Lazio", { ty: "sport", g: "Calcio", m: ["sport"], teams: ["Roma", "Lazio"], cat: undefined, vc: undefined, s: "rai1" });
    const t = (s: Stasera) => candidates(pal, s, { extra: [partita, azione] }).map((x) => x.it.t);
    expect(t(st({ umore: ["sport"] }))).not.toContain("Roma-Lazio");
    expect(t(st({ team: "Roma" }))).toContain("Roma-Lazio");
    expect(t(st({ tipo: "sport" }))).toContain("Roma-Lazio");
  });
});
