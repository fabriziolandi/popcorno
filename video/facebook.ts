// Video "Stasera in TV": lo stesso Reel anche sulla pagina Facebook Popcorno, una volta al giorno (dal 21/12/2026).
// API Graph di Meta, Reel della pagina in tre passi: start (id del video), caricamento da indirizzo pubblico
// (rupload, header file_url), finish con video_state=PUBLISHED. Si chiama DOPO la pubblicazione su Cloudflare.
//   npx tsx video/facebook.ts <indirizzo del video>     (descrizione da public/video/stasera.txt)
// Variabili: FB_PAGE_ID e IG_ACCESS_TOKEN (token della pagina, che non scade; serve pages_manage_posts).
// Senza, non pubblica ed esce con 0.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const VERSIONE = "v22.0";
const API = `https://graph.facebook.com/${VERSIONE}`;

export type ReelPagina = { pagina: string; token: string; video: string; descrizione: string };

async function chiama(f: typeof fetch, url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const r = await f(url, init);
  const testo = await r.text();
  if (!r.ok) throw new Error(`Facebook: risposta ${r.status} ${testo.slice(0, 300)}`);
  return JSON.parse(testo);
}
const modulo = (campi: Record<string, string>): RequestInit => ({ method: "POST", body: new URLSearchParams(campi) });

// Restituisce l'id del video pubblicato.
export async function pubblicaReelPagina(o: ReelPagina, f: typeof fetch = fetch): Promise<string> {
  const inizio = await chiama(f, `${API}/${o.pagina}/video_reels`, modulo({ upload_phase: "start", access_token: o.token }));
  const id = String(inizio.video_id);
  const caricato = await chiama(f, `https://rupload.facebook.com/video-upload/${VERSIONE}/${id}`,
    { method: "POST", headers: { Authorization: `OAuth ${o.token}`, file_url: o.video } });
  if (caricato.success !== true) throw new Error(`Facebook: caricamento non riuscito ${JSON.stringify(caricato).slice(0, 200)}`);
  const fine = await chiama(f, `${API}/${o.pagina}/video_reels`, modulo({ upload_phase: "finish", video_id: id,
    video_state: "PUBLISHED", description: o.descrizione, access_token: o.token }));
  if (fine.success !== true) throw new Error(`Facebook: pubblicazione non riuscita ${JSON.stringify(fine).slice(0, 200)}`);
  return id;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pagina = process.env.FB_PAGE_ID, token = process.env.IG_ACCESS_TOKEN, video = process.argv[2];
  if (!pagina || !token) {
    console.log("niente Facebook: mancano FB_PAGE_ID o IG_ACCESS_TOKEN");
    process.exit(0);
  }
  const radice = resolve(fileURLToPath(import.meta.url), "../..");
  const testo = resolve(radice, "public/video/stasera.txt");
  if (!video || !existsSync(testo)) {
    console.log("niente Facebook: stasera non c'è il video");
    process.exit(0);
  }
  const id = await pubblicaReelPagina({ pagina, token, video, descrizione: readFileSync(testo, "utf8").trim() });
  console.log(`Reel pubblicato sulla pagina Facebook (video ${id})`);
}
