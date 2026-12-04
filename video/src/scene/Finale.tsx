import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, MARGINE, TESTO, TITOLI } from "../stile";
import { Entra } from "./Entra";

export const Finale: React.FC = () => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const salto = spring({ frame: f - 12, fps, config: { damping: 6 } });
  return (
    <div style={{ position: "absolute", top: 440, left: MARGINE, right: 160, textAlign: "center" }}>
      <Entra><div style={{ fontFamily: TITOLI, fontWeight: 800, fontSize: 100, color: C.testo, lineHeight: 1 }}>Non ti convince?</div></Entra>
      <div style={{ fontSize: 170, marginTop: 40, transform: `scale(${0.6 + salto * 0.4})` }}>🍿</div>
      <Entra ritardo={10}>
        <div style={{ fontFamily: TITOLI, fontWeight: 800, fontSize: 132, color: C.luce, marginTop: 20,
          textShadow: "0 0 60px rgba(255,181,71,.55)" }}>popcorno.it</div>
      </Entra>
      <Entra ritardo={18}>
        <div style={{ fontFamily: TESTO, fontWeight: 700, fontSize: 56, color: C.testo, marginTop: 24 }}>trova quello giusto per te</div>
        <div style={{ fontFamily: TESTO, fontWeight: 500, fontSize: 40, color: C.muto, marginTop: 18 }}>gratis · senza account · link in bio</div>
      </Entra>
    </div>
  );
};
