// Video "Stasera in TV" (4/12/2026): un'email al giorno all'utente con il video allegato, il link e la didascalia
// con gli hashtag, da caricare su Instagram e TikTok dal telefono. Invio con l'API di Resend.
//   npx tsx video/mail.ts        (legge public/video/stasera.mp4 e .txt, public/data/oggi.json)
// Variabili: RESEND_API_KEY e MAIL_TO (senza, non invia ed esce con 0), MAIL_FROM (di default video@popcorno.it).
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const LINK_VIDEO = "https://popcorno.it/video/stasera.mp4";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const giorno = (data: string) =>
  new Date(data + "T12:00:00").toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });

export function email(didascalia: string, data: string): { subject: string; text: string; html: string } {
  const subject = `🎬 Video di stasera · ${giorno(data)}`;
  const text = [`Il video di stasera è allegato (anche qui: ${LINK_VIDEO}).`,
    "Salvalo sul telefono e caricalo su Instagram e TikTok con questa didascalia:", "", didascalia].join("\n");
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#151a44">
<p>Il video di stasera è allegato. Se non si apre: <a href="${LINK_VIDEO}">${LINK_VIDEO}</a></p>
<p>Salvalo sul telefono e caricalo su Instagram e TikTok con questa didascalia (tieni premuto per copiarla):</p>
<pre style="white-space:pre-wrap;font-family:inherit;background:#f3f1ff;padding:14px;border-radius:10px">${esc(didascalia)}</pre>
<p style="color:#666">Consiglio: un suono di tendenza a volume basso aiuta il video a girare. Pubblica tra le 18 e le 20.</p></div>`;
  return { subject, text, html };
}

export type Invio = { chiave: string; a: string; da: string; didascalia: string; data: string; video: Uint8Array };

export async function invia(o: Invio, f: typeof fetch = fetch): Promise<void> {
  const m = email(o.didascalia, o.data);
  const r = await f("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${o.chiave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: o.da, to: [o.a], subject: m.subject, text: m.text, html: m.html,
      attachments: [{ filename: `stasera-${o.data}.mp4`, content: Buffer.from(o.video).toString("base64") }] }),
  });
  if (!r.ok) throw new Error(`Resend: risposta ${r.status} ${(await r.text()).slice(0, 200)}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const chiave = process.env.RESEND_API_KEY, a = process.env.MAIL_TO;
  if (!chiave || !a) {
    console.log("niente email: mancano RESEND_API_KEY o MAIL_TO");
    process.exit(0);
  }
  const radice = resolve(fileURLToPath(import.meta.url), "../..");
  if (!existsSync(resolve(radice, "public/video/stasera.mp4"))) {
    console.log("niente email: stasera non c'è il video");
    process.exit(0);
  }
  const data = JSON.parse(readFileSync(resolve(radice, "public/data/oggi.json"), "utf8")).data as string;
  await invia({ chiave, a, da: process.env.MAIL_FROM || "Popcorno <video@popcorno.it>", data,
    didascalia: readFileSync(resolve(radice, "public/video/stasera.txt"), "utf8").trim(),
    video: readFileSync(resolve(radice, "public/video/stasera.mp4")) });
  console.log("email del video inviata");
}
