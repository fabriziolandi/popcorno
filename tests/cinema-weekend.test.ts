// Post del sabato e della domenica sulla pagina Facebook: "Cosa c'è al cinema oggi?" con il link a popcorno.it/cinema/.
import { describe, expect, it } from "vitest";
import { filmPiuInSala, testoPost, pubblicaPostPagina } from "../video/cinema-weekend";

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
    const t = testoPost(["Dune: Parte Tre", "Avengers: Doomsday"], 98, "sabato");
    expect(t).toContain("Cosa c'è al cinema oggi?");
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
