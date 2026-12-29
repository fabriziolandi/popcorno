import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Formato } from "../../scegli";
import { ACCENTO, C, MARGINE, TESTO, TITOLI } from "../stile";
import { Entra } from "./Entra";

export const Finale: React.FC<{ titolo: string; sotto?: string; formato: Formato }> = ({ titolo, sotto, formato }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const salto = spring({ frame: f - 12, fps, config: { damping: 6 } });
  const sito = formato === "cinema" ? "popcorno.it/cinema" : "popcorno.it";
  return (
    <div style={{ position: "absolute", top: 440, left: MARGINE, right: 160, textAlign: "center" }}>
      <Entra><div style={{ fontFamily: TITOLI, fontWeight: 800, fontSize: titolo.length <= 18 ? 100 : 84, color: C.testo, lineHeight: 1 }}>{titolo}</div></Entra>
      <div style={{ fontSize: 170, marginTop: 40, transform: `scale(${0.6 + salto * 0.4})` }}>{formato === "cinema" ? "🎟️" : "🍿"}</div>
      <Entra ritardo={10}>
        <div style={{ fontFamily: TITOLI, fontWeight: 800, fontSize: sito.length > 12 ? 96 : 132, color: ACCENTO[formato], marginTop: 20,
          textShadow: `0 0 60px ${ACCENTO[formato]}8c` }}>{sito}</div>
      </Entra>
      <Entra ritardo={18}>
        {sotto ? <div style={{ fontFamily: TESTO, fontWeight: 700, fontSize: 52, color: C.testo, marginTop: 24 }}>{sotto}</div> : null}
        <div style={{ fontFamily: TESTO, fontWeight: 500, fontSize: 40, color: C.muto, marginTop: 18 }}>gratis · senza account · link in bio</div>
      </Entra>
    </div>
  );
};
