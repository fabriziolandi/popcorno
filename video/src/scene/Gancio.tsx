import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, MARGINE, OSD, TESTO, TITOLI } from "../stile";
import { Entra } from "./Entra";

const breve = (data: string) =>
  new Date(data + "T12:00:00").toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" }).toUpperCase();

export const Gancio: React.FC<{ data: string }> = ({ data }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const giu = spring({ frame: f - 30, fps, config: { damping: 8 } });
  return (
    <div style={{ position: "absolute", top: 480, left: MARGINE, right: 160 }}>
      <Entra>
        <div style={{ fontFamily: OSD, fontSize: 64, color: C.osd, letterSpacing: 4 }}>▶ STASERA · {breve(data)}</div>
      </Entra>
      <Entra ritardo={5}>
        <div style={{ fontFamily: TITOLI, fontWeight: 800, fontSize: 124, lineHeight: 1, color: C.testo, marginTop: 30 }}>
          Non sai cosa guardare stasera?
        </div>
      </Entra>
      <Entra ritardo={18}>
        <div style={{ fontFamily: TESTO, fontWeight: 700, fontSize: 72, color: C.luce, marginTop: 50 }}>
          Te lo dico io <span style={{ display: "inline-block", transform: `translateY(${(1 - giu) * -40}px)` }}>👇</span>
        </div>
      </Entra>
    </div>
  );
};
