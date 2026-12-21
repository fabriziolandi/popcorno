// Video "Stasera in TV": pubblicazione automatica su Instagram come Reel, una volta al giorno (dal 21/12/2026).
// API Graph di Meta (Instagram con login Facebook, come AI Sport Prediction): Instagram scarica il video da un
// indirizzo pubblico, quindi si chiama DOPO la pubblicazione del sito su Cloudflare.
//   npx tsx video/instagram.ts <indirizzo del video>     (didascalia da public/video/stasera.txt)
// Variabili: IG_USER_ID (id dell'account Instagram professionale) e IG_ACCESS_TOKEN (token della pagina
// Facebook collegata, che non scade). Senza, non pubblica ed esce con 0.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://graph.facebook.com/v22.0";

export type Reel = { utente: string; token: string; video: string; didascalia: string };
type Opzioni = { f?: typeof fetch; attesa?: (ms: number) => Promise<void>; tentativi?: number; pausa?: number };

async function chiama(f: typeof fetch, url: string, corpo?: Record<string, string>): Promise<Record<string, unknown>> {
  const r = await f(url, corpo ? { method: "POST", body: new URLSearchParams(corpo) } : {});
  const testo = await r.text();
  if (!r.ok) throw new Error(`Instagram: risposta ${r.status} ${testo.slice(0, 300)}`);
  return JSON.parse(testo);
}

// Crea il contenitore del Reel, aspetta che Instagram abbia elaborato il video, poi lo pubblica.
// Restituisce l'id del post.
export async function pubblicaReel(o: Reel, { f = fetch, attesa = (ms) => new Promise((r) => setTimeout(r, ms)),
  tentativi = 40, pausa = 15000 }: Opzioni = {}): Promise<string> {
  const contenitore = await chiama(f, `${API}/${o.utente}/media`, {
    media_type: "REELS", video_url: o.video, caption: o.didascalia, share_to_feed: "true", access_token: o.token });
  const id = String(contenitore.id);
  for (let i = 0; ; i++) {
    const s = await chiama(f, `${API}/${id}?fields=status_code,status&access_token=${encodeURIComponent(o.token)}`);
    if (s.status_code === "FINISHED") break;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED")
      throw new Error(`Instagram: video non accettato (${s.status_code}: ${s.status ?? ""})`);
    if (i + 1 >= tentativi) throw new Error(`Instagram: video ancora in elaborazione dopo ${(tentativi * pausa) / 1000} s`);
    await attesa(pausa);
  }
  const post = await chiama(f, `${API}/${o.utente}/media_publish`, { creation_id: id, access_token: o.token });
  return String(post.id);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const utente = process.env.IG_USER_ID, token = process.env.IG_ACCESS_TOKEN, video = process.argv[2];
  if (!utente || !token) {
    console.log("niente Instagram: mancano IG_USER_ID o IG_ACCESS_TOKEN");
    process.exit(0);
  }
  const radice = resolve(fileURLToPath(import.meta.url), "../..");
  const testo = resolve(radice, "public/video/stasera.txt");
  if (!video || !existsSync(testo)) {
    console.log("niente Instagram: stasera non c'è il video");
    process.exit(0);
  }
  const id = await pubblicaReel({ utente, token, video, didascalia: readFileSync(testo, "utf8").trim() });
  console.log(`Reel pubblicato su Instagram (id ${id})`);
}
