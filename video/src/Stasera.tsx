// Video "Stasera in TV" (4/12/2026): le scene una dopo l'altra, ognuna lunga quanto la sua voce.
import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { Copione, Scena } from "../scegli";
import { Finale } from "./scene/Finale";
import { Film } from "./scene/Film";
import { Gancio } from "./scene/Gancio";
import { ACCENTO, C, caricaFont, MARGINE, TESTO, TITOLI } from "./stile";

export type ScenaVideo = Scena & { durata?: number };
export type CopioneVideo = Omit<Copione, "scene"> & { scene: ScenaVideo[] };

const giorno = (data: string) =>
  new Date(data + "T12:00:00").toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });

const Fondo: React.FC<{ accento: string }> = ({ accento }) => {
  const f = useCurrentFrame();
  const y = 18 + Math.sin(f / 90) * 4;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 70% ${y}%, ${accento}47, transparent 45%),
      radial-gradient(circle at 10% 95%, rgba(255,77,109,.18), transparent 40%), linear-gradient(${C.notte}, ${C.fondo})` }} />
  );
};

const Testata: React.FC<{ data: string }> = ({ data }) => (
  <div style={{ position: "absolute", top: 110, left: MARGINE, right: MARGINE, display: "flex", alignItems: "center", gap: 20 }}>
    <span style={{ fontFamily: TITOLI, fontWeight: 800, fontSize: 56, color: C.testo }}>🍿 popcorno</span>
    <span style={{ fontFamily: TESTO, fontWeight: 500, fontSize: 34, color: C.muto, marginLeft: "auto" }}>{giorno(data)}</span>
  </div>
);

// Sottotitoli: la voce a pezzi, ognuno per un tempo proporzionale alle lettere.
const Sottotitoli: React.FC<{ voce: string; sec: number }> = ({ voce, sec }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const parole = voce.split(/\s+/).filter(Boolean), pezzi: string[] = [];
  // pezzi di 4 parole al massimo, chiusi prima se una parola finisce con la punteggiatura
  let cur: string[] = [];
  for (const w of parole) { cur.push(w); if (cur.length === 4 || (/[.,:;?!]$/.test(w) && cur.length >= 2)) { pezzi.push(cur.join(" ")); cur = []; } }
  if (cur.length) pezzi.push(cur.join(" "));
  const tot = pezzi.reduce((a, p) => a + p.length, 0) || 1;
  let t = (f / fps) / Math.max(sec, 0.5) * tot, i = 0;
  while (i < pezzi.length - 1 && t > pezzi[i].length) { t -= pezzi[i].length; i++; }
  return (
    <div style={{ position: "absolute", top: 1430, left: MARGINE, right: 160, textAlign: "center" }}>
      <span style={{ fontFamily: TESTO, fontWeight: 700, fontSize: 50, lineHeight: 1.25, color: C.testo,
        background: "rgba(12,15,46,.82)", padding: "10px 22px", borderRadius: 18, boxDecorationBreak: "clone",
        WebkitBoxDecorationBreak: "clone" }}>{pezzi[i]}</span>
    </div>
  );
};

const Dissolvenza: React.FC<{ durata: number; children: React.ReactNode }> = ({ durata, children }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 8, durata - 6, durata], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

export const Stasera: React.FC<{ copione: CopioneVideo }> = ({ copione }) => {
  caricaFont();
  const { fps } = useVideoConfig();
  let da = 0;
  return (
    <AbsoluteFill style={{ backgroundColor: C.fondo }}>
      <Fondo accento={ACCENTO[copione.formato || "stasera"]} />
      <Testata data={copione.data} />
      {copione.scene.map((s) => {
        const durata = Math.ceil((s.durata || 3) * fps), from = da;
        da += durata;
        return (
          <Sequence key={s.id} from={from} durationInFrames={durata} name={s.id}>
            <Audio src={staticFile(`voce/${s.id}.mp3`)} />
            <Dissolvenza durata={durata}>
              {s.id === "gancio" && <Gancio data={copione.data} titolo={s.testo} sotto={s.sotto} formato={copione.formato || "stasera"} />}
              {s.film && <Film film={s.film} principale={s.id === "principale"} etichetta={s.etichetta} formato={copione.formato || "stasera"} />}
              {s.id === "finale" && <Finale titolo={s.testo} sotto={s.sotto} formato={copione.formato || "stasera"} />}
            </Dissolvenza>
            <Sottotitoli voce={s.voce} sec={(s.durata || 3) - 0.35} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
