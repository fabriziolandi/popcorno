// Video "Stasera in TV" (4/12/2026): video/genera.ts. Senza almeno 2 film adatti non fa il video e toglie quello vecchio
// (un video di ieri sarebbe falso). Il caso con il video vero si prova a mano e nel workflow (serve Chrome).
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("video/genera.ts", () => {
  it("con meno di 2 film: esce con 0, scrive 'niente video stasera' e cancella i file vecchi", () => {
    const dir = mkdtempSync(join(tmpdir(), "genera-"));
    const oggi = join(dir, "oggi.json"), out = join(dir, "video");
    writeFileSync(oggi, JSON.stringify({ data: "2026-12-04", items: [
      { t: "Solo", ty: "film", s: "iris", time: "21:00", m: [], w: [], g: "Drammatico", v: 7.5 }] }));
    spawnSync("node", ["-e", `require("fs").mkdirSync(${JSON.stringify(out)});require("fs").writeFileSync(${JSON.stringify(join(out, "stasera.mp4"))},"vecchio");require("fs").writeFileSync(${JSON.stringify(join(out, "stasera.txt"))},"vecchio")`]);
    expect(existsSync(join(out, "stasera.mp4"))).toBe(true);
    const r = spawnSync("npx", ["tsx", resolve("video/genera.ts"), oggi], {
      env: { ...process.env, VIDEO_OUT: out }, encoding: "utf8", shell: process.platform === "win32" });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("niente video stasera");
    expect(existsSync(join(out, "stasera.mp4"))).toBe(false);
    expect(existsSync(join(out, "stasera.txt"))).toBe(false);
  });
});
