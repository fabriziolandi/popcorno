// Problemi minori della prova dell'algoritmo, sistemati il 1/12/2026: sport, area senza lingua, MUBI d'essai,
// città senza orari dei cinema, titoli in alfabeti non latini.
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { fromRow, loadPalinsesto, titoloLeggibile, type Palinsesto } from "../src/lib/data";
import { candidates, ESSAI_MAX, score, sportPeso } from "../src/lib/scoring";
import { OD } from "../src/lib/sources";
import { DEFAULT_STATE } from "../src/lib/state";
import type { Item, Stasera } from "../src/lib/types";

const st = (p: Partial<Stasera> = {}): Stasera => ({ ...structuredClone(DEFAULT_STATE), tempo: "999", ...p });
const pal = (items: Item[] = [], cinema: Item[] = []): Palinsesto => ({ data: "2026-12-01", etichetta: "", aggiornato: "", fonti: [], items, ondemand: [], cinema });
const SERA = new Date(2026, 11, 1, 20, 0);
const sport = (t: string, g: string, teams?: string[]): Item => ({ t, ty: "sport", s: "rai2", time: "21:00", m: ["sport"], w: ["amici", "solo", "coppia"], g, teams });

describe("sport: non valgono tutti uguale", () => {
  const italia = sport("Nations League · Italia - Francia", "Calcio", ["Italia", "Francia"]);
  const premier = sport("Premier League · Arsenal - Manchester City", "Calcio", ["Arsenal", "Manchester City"]);
  const f1 = sport("GP Qatar: Gara F1", "Motori");
  const rally = sport("CIAR - Rally Regione Piemonte", "Sport");
  it("Italia, poi le grandi competizioni, le voci generiche in fondo", () => {
    expect([italia, premier, f1, rally].map(sportPeso)).toEqual([3, 2, 2, -1]);
    const l = candidates(pal([rally, premier, italia]), st({ tipo: "sport" }), { now: SERA }).map((x) => x.it.t);
    expect(l).toEqual([italia.t, premier.t, rally.t]);
  });
  it("guida.py scarta le voci che non sono partite e pulisce i nomi delle squadre", () => {
    const py = process.platform === "win32" ? "python" : "python3";
    const out = JSON.parse(execFileSync(py, ["-X", "utf8", "-c", `
import sys, types, json
from datetime import timezone, timedelta
z = types.ModuleType("zoneinfo"); z.ZoneInfo = lambda k: timezone(timedelta(hours=1)); sys.modules["zoneinfo"] = z
sys.path.insert(0, "scripts"); import guida
r = [guida.sport_item("now", "21:00", t) for t in ["Memory - Rai Sport", "CIAR - Rally Regione Piemonte - PS11", "Bosnia Erzegovina - Lituania Fiba Qualificazioni World Cup", "Francia - Sudafrica Nations Championship"]]
print(json.dumps([x and {"t": x["t"], "teams": x.get("teams")} for x in r]))`], { encoding: "utf8" }));
    expect(out[0]).toBeNull();
    expect(out[1]).toBeNull();
    expect(out[2].teams).toEqual(["Bosnia Erzegovina", "Lituania"]);
    expect(out[3].teams).toEqual(["Francia", "Sudafrica"]);
  });
});

describe("area scelta: film e serie senza lingua scendono", () => {
  const base = (t: string, p: Partial<Item>): Item => ({ t, ty: "film", s: "netflix", m: [], w: ["solo", "coppia", "amici"], g: "Commedia", v: 7, vc: 3000, pop: 50, cat: 1, ...p });
  it("con 'Italia' un film italiano passa davanti a uno senza lingua; senza aree no", () => {
    const ita = base("Perfetti sconosciuti", { l: "it" });
    const boh = base("Love on the Rise", { l: "", v: 7.2 });
    const t = (s: Stasera) => candidates(pal(), s, { extra: [boh, ita], now: SERA }).map((x) => x.it).filter((it) => !OD.includes(it)).map((it) => it.t);
    expect(t(st({ aree: ["italia"] }))).toEqual(["Perfetti sconosciuti", "Love on the Rise"]);
    expect(t(st())[0]).toBe("Love on the Rise");
  });
});

describe("MUBI d'essai: il voto ha un tetto", () => {
  it("il punteggio d'essai non supera ESSAI_MAX", () => {
    const mubi = (v: number, vc: number): Item => ({ t: "x", ty: "film", s: "mubi", m: [], w: ["solo"], g: "Drammatico", v, vc, l: "en", pop: 10, cat: 1 });
    const s = st({ gen: ["essai"], subs: ["mubi"] });
    const bonus = (it: Item) => score(it, s, SERA).sc - score(it, st({ subs: ["mubi"] }), SERA).sc;
    expect(bonus(mubi(8.6, 9000)) - bonus(mubi(8.2, 9000))).toBeLessThanOrEqual(ESSAI_MAX);
    expect(bonus(mubi(9.5, 50000))).toBeLessThan(bonus(mubi(7.6, 900)) + ESSAI_MAX + 0.01);
  });
});

describe("cinema in una città senza orari", () => {
  const film: Item = { t: "Ti presento i Fotter", ty: "cinema", s: "cinema", m: [], w: ["solo", "coppia", "amici"], g: "Commedia", v: 7.1, vc: 300 };
  it("il perché dice che non ci sono gli orari di quella città", () => {
    const x = candidates(pal([], [film]), st({ tipo: "cinema", citta: "Sondrio" }), { shows: null, now: SERA })[0];
    expect(x.why[0]).toBe("non ho gli orari dei cinema di <b>Sondrio</b>: è nelle sale italiane, controlla se lo danno vicino a te");
    expect(candidates(pal([], [film]), st({ tipo: "cinema" }), { shows: null, now: SERA })[0].why[0]).not.toMatch(/orari/);
  });
});

describe("titoli in alfabeti non latini", () => {
  it("non si leggono e non si caricano dai cataloghi", async () => {
    expect(titoloLeggibile("हनुमान अंश")).toBe(false);
    expect(titoloLeggibile("千と千尋の神隠し")).toBe(false);
    expect(titoloLeggibile("기생충")).toBe(false);
    expect(titoloLeggibile("Брат")).toBe(false);
    expect(titoloLeggibile("Amélie – Il favoloso mondo · 2001 ★")).toBe(true);
    globalThis.fetch = (async () => new Response("{}", { status: 404 })) as typeof fetch;
    await loadPalinsesto();
    expect(fromRow("netflix", [1, 0, "हनुमान अंश", 2024, 7, [18], 50, "", 900, "hi"])).toBeNull();
    expect(fromRow("netflix", [2, 0, "Hanuman", 2024, 7, [18], 50, "", 900, "hi"])!.t).toBe("Hanuman");
  });
});
