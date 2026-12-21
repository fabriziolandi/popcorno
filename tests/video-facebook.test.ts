// Video "Stasera in TV": il Reel anche sulla pagina Facebook (API Graph di Meta, video_reels in tre passi).
import { describe, expect, it } from "vitest";
import { pubblicaReelPagina } from "../video/facebook";

const REEL = { pagina: "1533", token: "tok", video: "https://popcorno.it/video/stasera.mp4?v=9", descrizione: "Cosa guardi? 🍿\n#stasera" };

function finto(caricato = '{"success":true}', fine = '{"success":true}') {
  const chiamate: { url: string; init: RequestInit }[] = [];
  const f = async (url: string, init: RequestInit) => {
    chiamate.push({ url, init });
    const fase = new URLSearchParams(String(init.body ?? "")).get("upload_phase");
    if (fase === "start") return new Response('{"video_id":"V7","upload_url":"x"}');
    if (url.startsWith("https://rupload.facebook.com/")) return new Response(caricato);
    if (fase === "finish") return new Response(fine);
    return new Response("?", { status: 404 });
  };
  return { chiamate, f: f as unknown as typeof fetch };
}

describe("Reel sulla pagina Facebook", () => {
  it("start, caricamento dall'indirizzo pubblico, finish pubblicato con la descrizione", async () => {
    const { chiamate, f } = finto();
    expect(await pubblicaReelPagina(REEL, f)).toBe("V7");
    expect(chiamate.map((c) => c.url)).toEqual([
      "https://graph.facebook.com/v22.0/1533/video_reels",
      "https://rupload.facebook.com/video-upload/v22.0/V7",
      "https://graph.facebook.com/v22.0/1533/video_reels"]);
    const h = chiamate[1].init.headers as Record<string, string>;
    expect(h.Authorization).toBe("OAuth tok");
    expect(h.file_url).toBe(REEL.video);
    const fine = new URLSearchParams(String(chiamate[2].init.body));
    expect(fine.get("video_id")).toBe("V7");
    expect(fine.get("video_state")).toBe("PUBLISHED");
    expect(fine.get("description")).toBe(REEL.descrizione);
  });
  it("se il caricamento non riesce, non pubblica", async () => {
    const { chiamate, f } = finto('{"success":false}');
    await expect(pubblicaReelPagina(REEL, f)).rejects.toThrow("caricamento");
    expect(chiamate).toHaveLength(2);
  });
  it("un errore dell'API riporta lo stato", async () => {
    const f = (async () => new Response('{"error":{"message":"(#200) pages_manage_posts"}}', { status: 403 })) as unknown as typeof fetch;
    await expect(pubblicaReelPagina(REEL, f)).rejects.toThrow(/403.*pages_manage_posts/);
  });
});
