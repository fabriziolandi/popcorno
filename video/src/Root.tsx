import React from "react";
import { Composition, staticFile } from "remotion";
import { Stasera, type CopioneVideo } from "./Stasera";

export const FPS = 30;
const vuoto: CopioneVideo = { data: "2026-12-04", formato: "stasera", didascalia: "", hashtag: "", scene: [] };

// Il copione (con le durate della voce) lo scrive video/genera.mjs in video/public/copione.json.
export const RemotionRoot: React.FC = () => (
  <Composition
    id="Stasera"
    component={Stasera}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={300}
    defaultProps={{ copione: vuoto }}
    calculateMetadata={async ({ props }) => {
      const copione: CopioneVideo = props.copione.scene.length ? props.copione : await (await fetch(staticFile("copione.json"))).json();
      const durationInFrames = copione.scene.reduce((a, s) => a + Math.ceil((s.durata || 3) * FPS), 0) || 300;
      return { durationInFrames, props: { copione } };
    }}
  />
);
