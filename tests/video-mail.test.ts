// Video "Stasera in TV" (4/12/2026): ogni giorno un'email all'utente con il video allegato, il link e la didascalia
// con gli hashtag, da caricare su Instagram e TikTok dal telefono. Invio con Resend (come le email di accesso).
import { describe, expect, it } from "vitest";
import { email, invia } from "../video/mail";

const DIDA = "Cosa guardi stasera? 🍿\n\n🎭 A · 21:00 · Iris (se vuoi emozionarti)\n\n#cosaguardare #stasera <b>";

describe("email del video", () => {
  it("oggetto con il giorno, link al video, didascalia intera e HTML sicuro", () => {
    const m = email(DIDA, "2026-12-04");
    expect(m.subject).toBe("🎬 Video di stasera · venerdì 4 dicembre");
    expect(m.text).toContain("https://popcorno.it/video/stasera.mp4");
    expect(m.text).toContain(DIDA);
    expect(m.html).toContain('href="https://popcorno.it/video/stasera.mp4"');
    expect(m.html).toContain("#cosaguardare #stasera &lt;b&gt;");
    expect(m.html).not.toContain("<b>\n");
  });
  it("invia a Resend con il video allegato in base64", async () => {
    const chiamate: { url: string; init: RequestInit }[] = [];
    const finto = async (url: string, init: RequestInit) => { chiamate.push({ url, init }); return new Response('{"id":"x"}', { status: 200 }); };
    await invia({ chiave: "re_prova", a: "io@example.com", da: "Popcorno <video@popcorno.it>", didascalia: DIDA, data: "2026-12-04",
      video: new Uint8Array([1, 2, 3]) }, finto as typeof fetch);
    expect(chiamate).toHaveLength(1);
    expect(chiamate[0].url).toBe("https://api.resend.com/emails");
    expect((chiamate[0].init.headers as Record<string, string>).Authorization).toBe("Bearer re_prova");
    const body = JSON.parse(String(chiamate[0].init.body));
    expect(body.to).toEqual(["io@example.com"]);
    expect(body.from).toBe("Popcorno <video@popcorno.it>");
    expect(body.attachments).toEqual([{ filename: "stasera-2026-12-04.mp4", content: "AQID" }]);
  });
  it("se Resend risponde con un errore, invia lancia un errore con lo stato", async () => {
    const finto = async () => new Response("no", { status: 422 });
    await expect(invia({ chiave: "k", a: "a@b.it", da: "d@popcorno.it", didascalia: DIDA, data: "2026-12-04", video: new Uint8Array() },
      finto as unknown as typeof fetch)).rejects.toThrow("422");
  });
});
