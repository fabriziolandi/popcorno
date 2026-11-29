// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  descrizione, giornoRoma, leggiProposta, serataRoma, linkProposta, propostaDa, quando, testoProposta, type Proposta,
} from "../src/lib/condividi";
import { DEFAULT_STATE } from "../src/lib/state";
import type { Item, Stasera } from "../src/lib/types";

const st = (p: Partial<Stasera> = {}): Stasera => ({ ...structuredClone(DEFAULT_STATE), ...p });
const film: Item = {
  t: "Il gladiatore", ty: "film", s: "rai1", m: [], w: [], g: "Azione", time: "21:30",
  tmdb: "movie/98", p: "/ty8TGRuvJLPUmAR1H1nRIsgwvim.jpg", d: "Roma, 180 d.C.",
};
// Ora italiana (inverno, UTC+1).
const roma = (s: string) => new Date(s + "+01:00");
const parse = (url: string) => Object.fromEntries(new URL(url).searchParams);

describe("proposta da condividere", () => {
  it("prende solo titolo, tipo, dove, quando, id TMDB, locandina, genere e trama", () => {
    const pr = propostaDa(film, st({ citta: "Milano", liked: ["X"] }), "2026-11-29");
    expect(pr).toEqual({ t: "Il gladiatore", ty: "film", s: "rai1", ora: "21:30", il: "2026-11-29", id: "movie/98", p: "/ty8TGRuvJLPUmAR1H1nRIsgwvim.jpg", gen: "Azione", d: "Roma, 180 d.C." });
  });

  it("in streaming non mette ora e giorno; al cinema mette il giorno ma non la città", () => {
    const od: Item = { t: "Up", ty: "film", s: "disney", m: [], w: [], g: "Animazione" };
    expect(propostaDa(od, st({ subs: ["disney"] }), "2026-11-29")).toEqual({ t: "Up", ty: "film", s: "disney", gen: "Animazione" });
    const sala: Item = { t: "Wicked", ty: "cinema", s: "cinema", m: [], w: [], g: "Musical", p: "/abc.jpg" };
    const pr = propostaDa(sala, st({ citta: "Milano" }), "2026-11-29");
    expect(pr).toEqual({ t: "Wicked", ty: "cinema", s: "cinema", il: "2026-11-29", p: "/abc.jpg", gen: "Musical" });
    expect(JSON.stringify(pr)).not.toContain("Milano");
  });

  it("porta con sé una trama breve quando c'è, anche con l'id TMDB", () => {
    const tv: Item = { t: "Report", ty: "show", s: "rai3", m: [], w: [], g: "Inchiesta", time: "21:20", d: "Inchieste giornalistiche ".repeat(20) };
    const pr = propostaDa(tv, st(), "2026-11-29");
    expect(pr.d!.length).toBeLessThanOrEqual(141);
    expect(pr.d!.endsWith("…")).toBe(true);
    expect(propostaDa(film, st(), "2026-11-29").d).toBe("Roma, 180 d.C.");
    expect(propostaDa({ ...film, d: "" }, st(), "2026-11-29").d).toBeUndefined();
  });

  it("il link porta a /proposta/ con da=condivisione e il canale, e si rilegge uguale", () => {
    const pr = propostaDa(film, st(), "2026-11-29");
    const url = linkProposta(pr, "whatsapp", "https://popcorno.it");
    expect(url.startsWith("https://popcorno.it/proposta/?")).toBe(true);
    const q = parse(url);
    expect(q.da).toBe("condivisione");
    expect(q.via).toBe("whatsapp");
    expect(leggiProposta(q)).toEqual(pr);
  });

  it("rilegge anche i valori che il router ha trasformato in numeri", () => {
    expect(leggiProposta({ t: 1917, ty: "film", s: "netflix" })).toEqual({ t: "1917", ty: "film", s: "netflix" });
  });

  it("scarta i valori non validi e tiene il resto", () => {
    expect(leggiProposta({})).toBeNull();
    expect(leggiProposta({ t: "   " })).toBeNull();
    const pr = leggiProposta({
      t: "  Titolo\u0000 strano  ", ty: "virus", s: "sito-finto", ora: "25:00", il: "29/11/2026",
      id: "movie/../x", p: "//evil.example/x.jpg", gen: "x".repeat(200),
    })!;
    expect(pr).toEqual({ t: "Titolo strano", gen: "x".repeat(40) });
    expect(leggiProposta({ t: "x".repeat(500) })!.t.length).toBe(120);
    expect(leggiProposta({ t: "A", p: "https://evil.example/x.jpg" })).toEqual({ t: "A" });
  });
});

describe("testo da mandare", () => {
  it("dice dove e quando, senza ripetere stasera", () => {
    expect(testoProposta(film, st())).toBe("Stasera guardiamo «Il gladiatore» alle 21:30 su Rai 1? 🍿");
    expect(testoProposta({ t: "Up", ty: "film", s: "disney", m: [], w: [], g: "" }, st({ subs: ["disney"] })))
      .toBe("Stasera guardiamo «Up» su Disney+? 🍿");
    expect(testoProposta({ t: "Wicked", ty: "cinema", s: "cinema", m: [], w: [], g: "" }, st({ citta: "Milano" })))
      .toBe("Stasera guardiamo «Wicked» al cinema a Milano? 🍿");
  });
});

describe("quando, sulla pagina d'arrivo", () => {
  const tv: Proposta = { t: "Il gladiatore", ty: "film", s: "rai1", ora: "21:30", il: "2026-11-29" };

  it("prima dell'inizio: stasera alle …", () => {
    expect(quando(tv, roma("2026-11-29T18:00:00"))).toEqual({ testo: "Stasera alle 21:30 su Rai 1", passato: false });
  });
  it("da poco iniziato: in onda ora", () => {
    expect(quando(tv, roma("2026-11-29T22:10:00"))).toEqual({ testo: "In onda ora su Rai 1 (dalle 21:30)", passato: false });
  });
  it("finito o giorni dopo: era in onda il …", () => {
    const passato = { testo: "Era in onda il 29 novembre alle 21:30 su Rai 1", passato: true };
    expect(quando(tv, roma("2026-11-29T23:45:00"))).toEqual(passato);
    expect(quando(tv, roma("2026-12-03T20:00:00"))).toEqual(passato);
  });
  it("dopo mezzanotte conta ancora come la sera del palinsesto", () => {
    const notte: Proposta = { ...tv, ora: "00:40" };
    expect(quando(notte, roma("2026-11-29T23:30:00"))).toEqual({ testo: "Stanotte alle 00:40 su Rai 1", passato: false });
    expect(quando(tv, roma("2026-11-30T00:30:00")).passato).toBe(true);
    expect(quando(notte, roma("2026-11-30T00:50:00"))).toEqual({ testo: "In onda ora su Rai 1 (dalle 00:40)", passato: false });
  });
  it("di pomeriggio: oggi alle …", () => {
    expect(quando({ ...tv, ora: "15:00" }, roma("2026-11-29T10:00:00")).testo).toBe("Oggi alle 15:00 su Rai 1");
  });
  it("streaming e cinema", () => {
    expect(quando({ t: "Up", s: "disney" }, roma("2026-12-20T10:00:00"))).toEqual({ testo: "Su Disney+", passato: false });
    const sala: Proposta = { t: "Wicked", ty: "cinema", s: "cinema", il: "2026-11-29" };
    expect(quando(sala, roma("2026-11-29T20:00:00"))).toEqual({ testo: "Al cinema", passato: false });
    expect(quando(sala, roma("2026-12-05T20:00:00"))).toEqual({ testo: "Era al cinema il 29 novembre", passato: true });
    expect(quando({ t: "Boh" }, roma("2026-11-29T20:00:00"))).toEqual({ testo: "", passato: false });
  });
  it("il giorno italiano, anche a cavallo della mezzanotte UTC", () => {
    expect(giornoRoma(new Date("2026-11-29T23:30:00Z"))).toBe("2026-11-30");
  });
  it("la serata: prima delle 5 è ancora quella del giorno prima", () => {
    expect(serataRoma(roma("2026-11-30T00:30:00"))).toBe("2026-11-29");
    expect(serataRoma(roma("2026-11-30T04:59:00"))).toBe("2026-11-29");
    expect(serataRoma(roma("2026-11-30T05:00:00"))).toBe("2026-11-30");
    expect(serataRoma(roma("2026-12-01T00:10:00"))).toBe("2026-11-30");
  });
  it("descrizione per l'anteprima", () => {
    expect(descrizione({ ...tv, gen: "Azione" }, quando(tv, roma("2026-11-29T18:00:00"))))
      .toBe("Stasera alle 21:30 su Rai 1 · Azione. Trova anche tu cosa guardare stasera su Popcorno.");
  });
});
