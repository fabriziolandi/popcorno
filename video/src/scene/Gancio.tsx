import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Formato } from "../../scegli";
import { ACCENTO, C, MARGINE, OSD, OSD_FORMATO, TESTO, TITOLI } from "../stile";
import { Entra } from "./Entra";

const breve = (data: string) =>
  new Date(data + "T12:00:00").toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" }).toUpperCase();
// Titoli corti più grandi, lunghi più piccoli: sempre dentro lo schermo.
const corpo = (t: string) => (t.length <= 16 ? 140 : t.length <= 26 ? 124 : 104);

export const Gancio: React.FC<{ data: string; titolo: string; sotto?: string; formato: Formato }> = ({ data, titolo, sotto, formato }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const giu = spring({ frame: f - 30, fps, config: { damping: 8 } });
  const riga = `${OSD_FORMATO[formato]} · ${breve(data)}`;
  return (
    <div style={{ position: "absolute", top: 480, left: MARGINE, right: 160 }}>
      <Entra>
        <div style={{ fontFamily: OSD, fontSize: riga.length > 22 ? 52 : 64, color: C.osd, letterSpacing: 4, whiteSpace: "nowrap" }}>{riga}</div>
      </Entra>
      <Entra ritardo={5}>
        <div style={{ fontFamily: TITOLI, fontWeight: 800, fontSize: corpo(titolo), lineHeight: 1, color: C.testo, marginTop: 30 }}>{titolo}</div>
      </Entra>
      {sotto ? (
        <Entra ritardo={18}>
          <div style={{ fontFamily: TESTO, fontWeight: 700, fontSize: sotto.length > 20 ? 60 : 72, color: ACCENTO[formato], marginTop: 50 }}>
            {sotto} <span style={{ display: "inline-block", transform: `translateY(${(1 - giu) * -40}px)` }}>👇</span>
          </div>
        </Entra>
      ) : null}
    </div>
  );
};
