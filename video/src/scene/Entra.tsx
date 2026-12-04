import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

// Ogni blocco entra salendo di 40px in circa 12 frame, dopo `ritardo` frame.
export const Entra: React.FC<{ ritardo?: number; children: React.ReactNode }> = ({ ritardo = 0, children }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const p = spring({ frame: f - ritardo, fps, config: { damping: 16, stiffness: 140 } });
  return <div style={{ opacity: interpolate(p, [0, 1], [0, 1]), transform: `translateY(${(1 - p) * 40}px)` }}>{children}</div>;
};
