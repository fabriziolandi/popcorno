// Video "Stasera in TV": pubblicazione automatica del Reel su Instagram (API Graph di Meta).
import { describe, expect, it } from "vitest";
import { pubblicaReel } from "../video/instagram";

const REEL = { utente: "1784", token: "tok&x", video: "https://popcorno.it/video/stasera.mp4?v=9", didascalia: "Cosa guardi? 🍿\n#stasera" };

function finto(stati: string[]) {
  const chiamate: { url: string; init?: RequestInit }[] = [];
  const f = async (url: string, init?: RequestInit) => {
    chiamate.push({ url, init });
    if (url.endsWith("/1784/media")) return new Response('{"id":"C1"}');
    if (url.includes("/C1?")) return new Response(JSON.stringify({ status_code: stati.shift() ?? "IN_PROGRESS", status: "x" }));
    if (url.endsWith("/media_publish")) return new Response('{"id":"P9"}');
    return new Response("?", { status: 404 });
  };
  return { chiamate, f: f as unknown as typeof fetch };
}
const subito = async () => {};

describe("Reel su Instagram", () => {
  it("crea il contenitore REELS, aspetta FINISHED e pubblica", async () => {
    const { chiamate, f } = finto(["IN_PROGRESS", "FINISHED"]);
    expect(await pubblicaReel(REEL, { f, attesa: subito })).toBe("P9");
    expect(chiamate.map((c) => c.url.split("?")[0].replace("https://graph.facebook.com/v22.0", ""))).toEqual(
      ["/1784/media", "/C1", "/C1", "/1784/media_publish"]);
    const crea = new URLSearchParams(String(chiamate[0].init?.body));
    expect(crea.get("media_type")).toBe("REELS");
    expect(crea.get("video_url")).toBe(REEL.video);
    expect(crea.get("caption")).toBe(REEL.didascalia);
    expect(crea.get("access_token")).toBe("tok&x");
    expect(chiamate[1].url).toContain("access_token=tok%26x");
    expect(new URLSearchParams(String(chiamate[3].init?.body)).get("creation_id")).toBe("C1");
  });
  it("se Instagram rifiuta il video, lancia un errore e non pubblica", async () => {
    const { chiamate, f } = finto(["ERROR"]);
    await expect(pubblicaReel(REEL, { f, attesa: subito })).rejects.toThrow("ERROR");
    expect(chiamate.some((c) => c.url.endsWith("/media_publish"))).toBe(false);
  });
  it("si arrende dopo i tentativi previsti", async () => {
    const { f } = finto([]);
    await expect(pubblicaReel(REEL, { f, attesa: subito, tentativi: 3, pausa: 10 })).rejects.toThrow("elaborazione");
  });
  it("un errore dell'API riporta lo stato e il messaggio", async () => {
    const f = (async () => new Response('{"error":{"message":"Invalid OAuth"}}', { status: 400 })) as unknown as typeof fetch;
    await expect(pubblicaReel(REEL, { f, attesa: subito })).rejects.toThrow(/400.*Invalid OAuth/);
  });
});
