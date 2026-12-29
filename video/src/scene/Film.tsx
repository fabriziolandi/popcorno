import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { FilmVideo } from "../../scegli";
import type { Formato } from "../../scegli";
import { ACCENTO, C, LARGO, MARGINE, OSD, TESTO, TITOLI } from "../stile";
import { Entra } from "./Entra";

// Titoli lunghi: più piccoli e a capo, mai fuori dalla card.
export const corpoTitolo = (t: string, principale: boolean) => {
  const n = t.length, base = principale ? 1 : 0.8;
  return Math.round((n <= 14 ? 108 : n <= 24 ? 92 : n <= 36 ? 76 : 62) * base);
};
const durTxt = (m: number) => (Math.floor(m / 60) ? `${Math.floor(m / 60)} h ` : "") + (m % 60 ? `${m % 60} min` : "");
const virgola = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");

const Etichetta: React.FC<{ testo: string; colore: string }> = ({ testo, colore }) => (
  <span style={{ fontFamily: TESTO, fontWeight: 700, fontSize: 34, letterSpacing: 2, color: C.fondo, background: colore,
    padding: "10px 24px", borderRadius: 999, textTransform: "uppercase" }}>{testo}</span>
);

const Voto: React.FC<{ v: number }> = ({ v }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const p = spring({ frame: f - 20, fps, config: { damping: 18 } });
  return (
    <div style={{ marginTop: 44 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 18 }}>
        <span style={{ fontFamily: TITOLI, fontWeight: 800, fontSize: 96, color: C.luce }}>{virgola(v * p)}</span>
        <span style={{ fontFamily: TESTO, fontWeight: 500, fontSize: 36, color: C.muto }}>voto TMDB su 10</span>
      </div>
      <div style={{ height: 22, borderRadius: 11, background: C.bordo, overflow: "hidden", marginTop: 10 }}>
        <div style={{ width: `${(v / 10) * 100 * p}%`, height: "100%", borderRadius: 11, background: `linear-gradient(90deg, ${C.onda}, ${C.luce})` }} />
      </div>
    </div>
  );
};

export const Film: React.FC<{ film: FilmVideo; principale: boolean; etichetta?: string; formato?: Formato }> = ({ film, principale, etichetta: e, formato = "stasera" }) => {
  const etichetta = e || (principale ? "Il consiglio di stasera" : film.perche ? `Se vuoi ${film.perche}` : "Oppure");
  const colore = formato === "stasera" ? (principale ? C.onda : C.luce) : ACCENTO[formato];
  return (
    <div style={{ position: "absolute", top: principale ? 360 : 480, left: MARGINE, width: LARGO }}>
      <Entra><Etichetta testo={etichetta} colore={colore} /></Entra>
      <Entra ritardo={4}>
        <div style={{ marginTop: 36, borderRadius: 44, padding: principale ? 56 : 48, border: `3px solid ${C.bordo}`,
          background: `linear-gradient(160deg, ${film.c[0]}cc, ${film.c[1]}cc), ${C.notte}` }}>
          <div style={{ fontSize: principale ? 150 : 120, lineHeight: 1 }}>{film.e}</div>
          <div style={{ fontFamily: TITOLI, fontWeight: 800, fontSize: corpoTitolo(film.t, principale), lineHeight: 1.02,
            color: C.testo, marginTop: 28, overflowWrap: "anywhere", textShadow: "0 4px 24px rgba(0,0,0,.35)" }}>{film.t}</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 18, marginTop: 30 }}>
            {film.sale ? <>
              <span style={{ fontFamily: OSD, fontSize: principale ? 120 : 100, lineHeight: 0.8, color: C.osd }}>{film.sale}</span>
              <span style={{ fontFamily: TESTO, fontWeight: 700, fontSize: principale ? 54 : 46, color: C.testo }}>{film.sale === 1 ? "sala" : "sale"} in Italia</span>
            </> : <>
              <span style={{ fontFamily: OSD, fontSize: principale ? 120 : 100, lineHeight: 0.8, color: C.osd }}>{film.ora}</span>
              <span style={{ fontFamily: TESTO, fontWeight: 700, fontSize: principale ? 54 : 46, color: C.testo }}>su {film.canale}</span>
            </>}
          </div>
        </div>
      </Entra>
      {principale && film.voto ? <Voto v={film.voto} /> : null}
      <Entra ritardo={principale ? 30 : 10}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 18, marginTop: 36, fontFamily: TESTO, fontWeight: 700, fontSize: 40, color: C.testo }}>
          {film.dur ? <span>⏱ {durTxt(film.dur)}</span> : null}
          {!principale && film.voto ? <span>★ {virgola(film.voto)}</span> : null}
          {principale && film.perche && !e ? <span style={{ color: C.luce }}>perfetto per {film.perche}</span> : null}
        </div>
      </Entra>
    </div>
  );
};
