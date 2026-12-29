// Post del sabato e della domenica sulla pagina Facebook: "Cosa c'è al cinema oggi?" con il link a popcorno.it/cinema/.
import { describe, expect, it } from "vitest";
import { APERTURE, daScoprire, filmPiuInSala, testoPost, pubblicaPostPagina } from "../video/cinema-weekend";

const sala = (t: string[]) => ({ f: t.map((x) => ({ t: x, o: ["21:00"] })) });
const CITTA = [
  { citta: "Roma", sale: [sala(["Dune: Parte Tre", "Avengers: Doomsday", "Exit 8"]), sala(["Dune: Parte Tre", "Avengers: Doomsday"])] },
  { citta: "Milano", sale: [sala(["Dune: Parte Tre", "Il rumore delle cose nuove"]), sala(["Avengers: Doomsday", "Dune: Parte Tre"])] },
  { citta: "Bari", sale: [sala(["Exit 8"])] },
];

describe("post del weekend sui cinema", () => {
  it("ordina i film per numero di sale che li proiettano in Italia", () => {
    expect(filmPiuInSala(CITTA, 3)).toEqual(["Dune: Parte Tre", "Avengers: Doomsday", "Exit 8"]);
  });

  it("il testo ha i film, il numero di città e il link", () => {
    const t = testoPost(["Dune: Parte Tre", "Avengers: Doomsday"], 98, "sabato", "2027-01-02");
    expect(APERTURE.some((a) => t.startsWith(a("sabato")))).toBe(true);
    expect(t).toContain("🎬 Dune: Parte Tre");
    expect(t).toContain("🎬 Avengers: Doomsday");
    expect(t).toContain("98 città");
    expect(t).toContain("https://popcorno.it/cinema/");
    expect(t).toContain("sabato");
  });

  it("pubblica sul feed della pagina con messaggio e link", async () => {
    const chiamate: { url: string; init: RequestInit }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      chiamate.push({ url, init });
      return new Response('{"id":"1533_42"}');
    }) as unknown as typeof fetch;
    expect(await pubblicaPostPagina({ pagina: "1533", token: "tok", testo: "ciao", link: "https://popcorno.it/cinema/" }, f)).toBe("1533_42");
    expect(chiamate[0].url).toBe("https://graph.facebook.com/v22.0/1533/feed");
    const b = new URLSearchParams(String(chiamate[0].init.body));
    expect(b.get("message")).toBe("ciao");
    expect(b.get("link")).toBe("https://popcorno.it/cinema/");
    expect(b.get("access_token")).toBe("tok");
  });

  it("segnala l'errore di Facebook", async () => {
    const f = (async () => new Response('{"error":{"message":"no"}}', { status: 403 })) as unknown as typeof fetch;
    await expect(pubblicaPostPagina({ pagina: "1", token: "t", testo: "x", link: "y" }, f)).rejects.toThrow("Facebook: risposta 403");
  });
});

describe("file di servizio nella cartella degli orari", () => {
  it("ignora i file senza sale (_schede.json, _tmdb.json)", () => {
    const citta = [
      { citta: "Roma", sale: [{ f: [{ t: "Dune" }, { t: "Wicked" }] }, { f: [{ t: "Dune" }] }] },
      { m693134: { d: "trama" } },
      { "dune|2026": 123 },
    ] as never[];
    expect(filmPiuInSala(citta, 2)).toEqual(["Dune", "Wicked"]);
  });
});

describe("post del weekend più vario (28/12/2026)", () => {
  const SABATI = ["2027-01-02", "2027-01-09", "2027-01-16", "2027-01-23"];
  it("l'apertura cambia nelle settimane e resta la stessa nello stesso giorno", () => {
    const prima = (d: string) => testoPost(["A", "B", "C"], 100, "sabato", d).split("\n")[0];
    expect(new Set(SABATI.map(prima)).size).toBeGreaterThanOrEqual(2);
    expect(prima("2027-01-02")).toBe(prima("2027-01-02"));
    expect(APERTURE.length).toBeGreaterThanOrEqual(4);
  });
  it("con un film da scoprire aggiunge la riga 💎", () => {
    expect(testoPost(["A", "B", "C"], 100, "domenica", "2027-01-03", "Piccolo film")).toContain("💎 Da scoprire: Piccolo film");
    expect(testoPost(["A", "B", "C"], 100, "domenica", "2027-01-03")).not.toContain("💎");
  });
  it("daScoprire: il voto più alto tra i film in almeno 20 sale, esclusi i più programmati", () => {
    const sale = (t: string, n: number) => Array.from({ length: n }, () => ({ f: [{ t }] }));
    const citta = [{ citta: "X", sale: [...sale("Grande", 50), ...sale("Bello", 20), ...sale("Bellissimo", 19), ...sale("Medio", 25)] }];
    const voti = new Map([["grande", 9], ["bello", 7.9], ["bellissimo", 8.8], ["medio", 6]]);
    expect(daScoprire(citta, voti, ["Grande"])).toBe("Bello");
    expect(daScoprire(citta, new Map(), ["Grande"])).toBeUndefined();
  });
});
