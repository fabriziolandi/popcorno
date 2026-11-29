// Correzioni dopo la prova dell'algoritmo con 112 scenari (29/11/2026): voti di pochissime persone,
// cartoni per bambini e per adulti, programmi già iniziati, spettacoli del cinema passati, 🍀 che
// rispetta le risposte.
import { describe, expect, it } from "vitest";
import { guidaDiStasera, minutiDa, nextTimes, type CityShows, type Palinsesto } from "../src/lib/data";
import { perBambini } from "../src/lib/genres";
import { lucky } from "../src/lib/lucky";
import { candidates, pickNow, votoPesato } from "../src/lib/scoring";
import { OD } from "../src/lib/sources";
import { DEFAULT_STATE } from "../src/lib/state";
import type { Item, Stasera } from "../src/lib/types";

const SERA = new Date(2026, 10, 29, 21, 0);
const st = (p: Partial<Stasera> = {}): Stasera => ({ ...structuredClone(DEFAULT_STATE), ...p });
const pal = (items: Item[] = [], ondemand: Item[] = [], cinema: Item[] = [], data = "2026-11-29"): Palinsesto =>
  ({ data, etichetta: "", aggiornato: "", fonti: [], items, ondemand, cinema });
const base = (t: string, p: Partial<Item> = {}): Item =>
  ({ t, ty: "film", s: "netflix", m: ["relax"], w: ["solo", "coppia", "amici"], g: "Commedia", v: 7, vc: 500, pop: 50, cat: 1, ...p });
// Senza on demand il palinsesto ripiega sui 3 titoli predefiniti (OD): qui non contano.
const titoli = (p: Palinsesto, s: Stasera, now = SERA, extra: Item[] = []) =>
  candidates(p, s, { now, extra }).map((x) => x.it).filter((it) => !OD.includes(it)).map((it) => it.t);
// "Mi sento fortunato" con random 0: il primo della classifica.
const fortunato = (items: Item[], s: Stasera, now = SERA) =>
  lucky(items, s, { now, palDate: "2026-11-29", skip: new Set(), random: () => 0 })?.it.t ?? null;

describe("voti di pochissime persone", () => {
  it("il voto pesato porta verso 6,5 i voti con pochi votanti", () => {
    expect(votoPesato(base("x", { v: 10, vc: 1 }))).toBeCloseTo((10 + 6.5 * 150) / 151, 5);
    expect(votoPesato(base("x", { v: 8, vc: 5000 }))).toBeGreaterThan(7.9);
    expect(votoPesato(base("x", { v: 7.5, vc: undefined }))).toBe(7.5); // guida TV: voto com'è
  });

  it("un ★10 da un voto non passa davanti a un ★8 da migliaia di voti", () => {
    const extra = [base("Zingara", { v: 10, vc: 25 }), base("Buono", { v: 8, vc: 4000 })];
    expect(titoli(pal(), st(), SERA, extra)[0]).toBe("Buono");
  });

  it("i titoli del catalogo con meno di 20 voti non si propongono, tranne le novità", () => {
    const extra = [base("Un voto", { v: 10, vc: 1 }), base("Nuovo", { v: 7, vc: 3, nuovo: 1 }), base("Ok", { vc: 30 })];
    expect(titoli(pal(), st(), SERA, extra).sort()).toEqual(["Nuovo", "Ok"]);
  });
});

describe("cartoni per bambini e per adulti", () => {
  it("per bambini solo con i generi Famiglia o Kids, senza generi da adulti", () => {
    expect(perBambini([16, 10762])).toBe(true);     // Winx, Peppa
    expect(perBambini([16, 10751, 12])).toBe(true); // Toy Story
    expect(perBambini([16, 35])).toBe(false);       // South Park, I Griffin
    expect(perBambini([16, 28, 14])).toBe(false);   // Jujutsu Kaisen 0
    expect(perBambini([10751, 27])).toBe(false);
  });

  const winx = base("Winx", { g: "Per bambini", gs: [16, 10762], kids: 1, w: ["famiglia", "coppia", "amici"], s: "raiplay" });
  const southPark = base("South Park", { g: "Animazione", gs: [16, 35], s: "raiplay" });
  const film = base("Commedia adulti", { s: "raiplay" });

  it("in coppia niente cartoni per bambini, a meno di sceglierli", () => {
    const p = pal([], [], [], "2026-11-29");
    expect(titoli(p, st({ chi: "coppia" }), SERA, [winx, film])).toEqual(["Commedia adulti"]);
    expect(titoli(p, st({ chi: "coppia", gen: ["animazione"] }), SERA, [winx, film])).toContain("Winx");
    expect(titoli(p, st({ chi: "coppia", likes: { "Per bambini": 1 } }), SERA, [winx, film])).toContain("Winx");
  });

  it("in famiglia niente animazione per adulti", () => {
    const t = titoli(pal(), st({ chi: "famiglia", umore: ["risate"] }), SERA, [winx, southPark, film]);
    expect(t).toContain("Winx");
    expect(t).not.toContain("South Park");
  });

  it("al cinema i film per bambini restano anche in coppia", () => {
    const robot = base("Il robot selvaggio", { ty: "cinema", s: "cinema", kids: 1, gs: [16, 10751], cat: undefined });
    expect(titoli(pal([], [], [robot]), st({ tipo: "cinema", chi: "coppia" }))).toEqual(["Il robot selvaggio"]);
  });
});

describe("programmi della guida già iniziati", () => {
  const tv = (t: string, time: string): Item => ({ ...base(t, { s: "rai1", cat: undefined, vc: undefined }), time });

  it("minutiDa e la serata dopo mezzanotte", () => {
    expect(minutiDa("20:35", SERA)).toBe(25);
    expect(minutiDa("21:30", SERA)).toBe(-30);
    expect(minutiDa("00:10", new Date(2026, 10, 30, 0, 30))).toBe(20);
    expect(minutiDa("21:00", new Date(2026, 10, 30, 0, 30))).toBe(210);
    expect(minutiDa("01:00", SERA)).toBeLessThan(0);
  });

  it("guidaDiStasera: stesso giorno, o il giorno prima prima delle 5", () => {
    expect(guidaDiStasera("2026-11-29", SERA)).toBe(true);
    expect(guidaDiStasera("2026-11-29", new Date(2026, 10, 30, 0, 30))).toBe(true);
    expect(guidaDiStasera("2026-11-29", new Date(2026, 10, 30, 9, 0))).toBe(false);
  });

  it("si propongono solo i programmi che iniziano o sono iniziati da al massimo 15 minuti", () => {
    const p = pal([tv("Affari tuoi", "20:35"), tv("Appena iniziato", "20:50"), tv("Film delle 21:30", "21:30")]);
    expect(titoli(p, st()).sort()).toEqual(["Appena iniziato", "Film delle 21:30"]);
  });

  it("dopo mezzanotte non tornano i programmi della sera", () => {
    const p = pal([tv("Love Guru", "21:00"), tv("Notte", "00:40")]);
    expect(titoli(p, st(), new Date(2026, 10, 30, 0, 30))).toEqual(["Notte"]);
  });

  it("con una guida vecchia non si propone nessun programma con orario", () => {
    const p = pal([tv("Ieri", "21:30")], [base("On demand")], [], "2026-11-28");
    expect(titoli(p, st())).toEqual(["On demand"]);
  });

  it("pickNow usa l'ora del dispositivo", () => {
    const p = pal([tv("Futuro", "23:59")], [], [], "2000-01-01");
    expect(pickNow(p, st(), null).map((x) => x.it.t)).not.toContain("Futuro");
  });
});

describe("cinema: spettacoli già passati", () => {
  const shows: CityShows = { citta: "Aosta", sale: [{ n: "Sala", ind: "", url: "", f: [{ t: "Le fragole", o: ["20:30"] }, { t: "Più tardi", o: ["20:00", "22:15"] }] }] };
  const cin = (t: string) => base(t, { ty: "cinema", s: "cinema", cat: undefined });

  it("nextTimes tiene solo gli spettacoli da iniziare, anche dopo mezzanotte", () => {
    expect(nextTimes(cin("Più tardi"), shows, "21:00")).toEqual(["22:15"]);
    expect(nextTimes(cin("Più tardi"), shows, "00:30")).toEqual([]);
  });

  it("si propongono solo i film con uno spettacolo ancora da iniziare", () => {
    const p = pal([], [], [cin("Le fragole"), cin("Più tardi")]);
    expect(candidates(p, st({ tipo: "cinema", citta: "Aosta" }), { shows, now: SERA }).map((x) => x.it.t)).toEqual(["Più tardi"]);
  });
});

describe("Mi sento fortunato rispetta le risposte", () => {
  const gratis = base("Gratis", { s: "raiplay", v: 7.5 });
  const netflix = base("Breaking Bad", { ty: "serie", v: 9.5, vc: 15000, pop: 300 });

  it("Solo cose gratis", () => {
    expect(fortunato([gratis, netflix], st())).toBe("Breaking Bad");
    expect(fortunato([gratis, netflix], st({ free: true }))).toBe("Gratis");
  });

  it("Quanto tempo hai?", () => {
    const lungo = base("Il padrino", { v: 9, vc: 20000, pop: 200, dur: 175 });
    const corto = base("Corto", { dur: 85 });
    expect(fortunato([lungo, corto], st({ tempo: "90" }))).toBe("Corto");
    expect(fortunato([lungo, corto], st({ tempo: "999" }))).toBe("Il padrino");
  });

  it("in famiglia niente drammi duri o animazione per adulti, e i titoli per bambini salgono", () => {
    const fight = base("Fight Club", { g: "Drammatico", gs: [18], v: 8.4, vc: 30000, pop: 100 });
    const sp = base("South Park", { g: "Animazione", gs: [16, 35], v: 8.5, vc: 4000, pop: 100 });
    const bimbi = base("Bluey", { g: "Per bambini", gs: [16, 10762], kids: 1, w: ["famiglia", "coppia", "amici"], v: 8.8, vc: 400, pop: 40 });
    const comm = base("Commedia", { gs: [35], v: 7, vc: 3000, pop: 50 });
    const fam = st({ chi: "famiglia" });
    expect(fortunato([fight, sp, comm], fam)).toBe("Commedia");
    expect(fortunato([fight, sp, comm, bimbi], fam)).toBe("Bluey");
  });

  it("con 'Al cinema' propone un film, non una serie", () => {
    const film = base("Un film", { v: 7, vc: 3000 });
    expect(fortunato([netflix, film], st({ tipo: "cinema" }))).toBe("Un film");
  });

  it("niente programmi già iniziati, anche dopo mezzanotte", () => {
    const tv = { ...base("Stasera alle 21", { s: "rai1", cat: undefined, vc: undefined, v: 9 }), time: "21:00" };
    expect(fortunato([tv], st(), new Date(2026, 10, 30, 0, 30))).toBeNull();
    expect(fortunato([tv], st(), new Date(2026, 10, 29, 20, 50))).toBe("Stasera alle 21");
  });
});
