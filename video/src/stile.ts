// Colori e font del sito (src/styles/app.css), per il video "Stasera in TV".
import { continueRender, delayRender, staticFile } from "remotion";

export const C = {
  notte: "#151a44", fondo: "#0c0f2e", bordo: "#2f377a", luce: "#ffb547", onda: "#ff4d6d",
  testo: "#f3f1ff", muto: "#a3a8da", osd: "#7dfcb0",
};
// Un colore d'accento per formato (28/12/2026): il formato si riconosce al primo secondo.
export const ACCENTO = { stasera: C.luce, voglie: "#c77dff", cinema: "#4dd8ff" } as const;
export const OSD_FORMATO = { stasera: "▶ STASERA", voglie: "▶ CHE VOGLIA HAI", cinema: "▶ AL CINEMA" } as const;
export const TITOLI = "'Bricolage Grotesque', sans-serif";
export const TESTO = "Figtree, sans-serif";
export const OSD = "VT323, monospace";
// Zona sicura: TikTok e Instagram coprono il fondo (didascalia) e la destra (pulsanti).
export const MARGINE = 80, LARGO = 1080 - 80 - 160;

const FONT: [string, string, string][] = [
  ["Bricolage Grotesque", "fonts/bricolage.woff2", "200 800"],
  ["Figtree", "fonts/figtree-500.woff2", "500"], ["Figtree", "fonts/figtree-700.woff2", "700"],
  ["VT323", "fonts/vt323.woff2", "400"],
];
let caricati = false;
export function caricaFont() {
  if (caricati || typeof document === "undefined") return;
  caricati = true;
  const h = delayRender("font");
  Promise.all(FONT.map(([n, f, w]) => new FontFace(n, `url(${staticFile(f)})`, { weight: w }).load().then((x) => document.fonts.add(x))))
    .then(() => continueRender(h), () => continueRender(h));
}
