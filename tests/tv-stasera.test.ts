// Più spazio alla TV di stasera (1/12/2026): popolarità TMDB nella guida e più punti a chi inizia a breve.
import { describe, expect, it } from "vitest";
import type { Palinsesto } from "../src/lib/data";
import { candidates, replica, REPLICA_POP, score, TV_DOPO, TV_ORA } from "../src/lib/scoring";
import { OD } from "../src/lib/sources";
import { DEFAULT_STATE } from "../src/lib/state";
import type { Item, Stasera } from "../src/lib/types";

const st = (p: Partial<Stasera> = {}): Stasera => ({ ...structuredClone(DEFAULT_STATE), tempo: "999", ...p });
const ORE = (h: number, m: number) => new Date(2026, 11, 1, h, m);
const tv = (t: string, time: string, p: Partial<Item> = {}): Item =>
  ({ t, ty: "serie", s: "cielo", time, m: [], w: ["solo", "coppia", "amici"], g: "Commedia", gs: [35], v: 8.4, vc: 9000, pop: 900, ...p });
const pal = (items: Item[]): Palinsesto => ({ data: "2026-12-01", etichetta: "", aggiornato: "", fonti: [], items, ondemand: [], cinema: [] });

describe("punti della TV di stasera", () => {
  const base = (now: Date, it: Item) => score(it, st(), now).sc - score({ ...it, time: undefined }, st(), now).sc;
  it("di più se inizia entro mezz'ora o è appena iniziato, meno se più tardi", () => {
    const friends = tv("Friends", "21:00");
    expect(base(ORE(20, 40), friends)).toBeCloseTo(TV_ORA);
    expect(base(ORE(21, 10), friends)).toBeCloseTo(TV_ORA);
    expect(base(ORE(20, 0), friends)).toBeCloseTo(TV_DOPO);
    expect(TV_ORA).toBeGreaterThan(TV_DOPO);
  });
  it("il perché dice quando inizia", () => {
    expect(score(tv("Friends", "21:00"), st(), ORE(20, 50)).why).toContain("inizia <b>tra 10 minuti</b>, alle 21:00");
    expect(score(tv("Friends", "21:00"), st(), ORE(21, 5)).why).toContain("è <b>appena iniziato</b> (21:00)");
    expect(score(tv("Friends", "22:30"), st(), ORE(20, 50)).why).toContain("inizia alle <b>22:30</b>");
    // dopo mezzanotte
    expect(score(tv("Notte", "00:40"), st(), new Date(2026, 11, 2, 0, 20)).why).toContain("inizia <b>tra 20 minuti</b>, alle 00:40");
  });
});

describe("repliche (3/12/2026)", () => {
  const pop = (it: Item, now = ORE(20, 0)) => score(it, st(), now).sc - score({ ...it, pop: undefined }, st(), now).sc;
  it("una serie in TV uscita da più di 2 anni prende al massimo REPLICA_POP punti di popolarità", () => {
    expect(replica(tv("Friends", "21:00", { y: "1994" }), ORE(20, 0))).toBe(true);
    expect(pop(tv("Friends", "21:00", { y: "1994" }))).toBeCloseTo(REPLICA_POP);
    expect(pop(tv("Piccola", "21:00", { y: "1994", pop: 3 }))).toBeCloseTo(Math.log10(4));
  });
  it("niente tetto per serie recenti, film, titoli senza anno e la stessa serie in streaming", () => {
    const pieno = Math.log10(901); // pop 900, sotto il tetto di 3
    expect(pop(tv("Nuova", "21:00", { y: "2025" }))).toBeCloseTo(pieno);
    expect(pop(tv("Film", "21:00", { y: "1994", ty: "film" }))).toBeCloseTo(pieno);
    expect(pop(tv("Senza anno", "21:00"))).toBeCloseTo(pieno);
    expect(pop({ ...tv("Friends", "", { y: "1994" }), time: undefined, s: "netflix", cat: 1 })).toBeCloseTo(pieno);
  });
  it("a parità del resto, un film in TV passa davanti a una replica molto popolare", () => {
    const film = tv("Le ali della libertà", "21:10", { ty: "film", s: "iris", pop: 48, y: "1994" });
    const l = candidates(pal([tv("Friends", "20:50", { y: "1994" }), film]), st({ subs: [] }), { now: ORE(20, 50) })
      .map((x) => x.it).filter((it) => !OD.includes(it)).map((it) => it.t);
    expect(l.slice(0, 2)).toEqual(["Le ali della libertà", "Friends"]);
  });
});

describe("proposte", () => {
  it("a pari titolo, la serie che sta per iniziare in TV passa davanti allo streaming", () => {
    const streaming: Item = { ...tv("The Office", ""), time: undefined, s: "prime", cat: 1 };
    const l = candidates(pal([tv("Friends", "21:00")]), st({ subs: ["prime"] }), { extra: [streaming], now: ORE(20, 50) })
      .map((x) => x.it).filter((it) => !OD.includes(it)).map((it) => it.t);
    expect(l).toEqual(["Friends", "The Office"]);
  });
  it("senza popolarità (programmi senza scheda TMDB) la TV non vince per forza", () => {
    const show = tv("Affari tuoi", "20:35", { ty: "show", g: "Intrattenimento", gs: undefined, v: 0, vc: undefined, pop: undefined, s: "rai1" });
    const streaming: Item = { ...tv("The Office", ""), time: undefined, s: "prime", cat: 1 };
    const l = candidates(pal([show]), st({ subs: ["prime"] }), { extra: [streaming], now: ORE(20, 30) }).map((x) => x.it.t);
    expect(l[0]).toBe("The Office");
  });
});
