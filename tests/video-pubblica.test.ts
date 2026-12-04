// Video "Stasera in TV": video/pubblica.sh tiene da parte l'ultimo video buono del giorno (cache del workflow) e lo
// rimette se un giro successivo non riesce a generarlo (revisione finale del 4/12/2026). GENERA sostituisce
// `npx tsx video/genera.ts` nei test.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

function prova(genera: string, scortaPrima?: string) {
  const dir = mkdtempSync(join(tmpdir(), "pubblica-"));
  const out = join(dir, "video"), scorta = join(dir, "scorta");
  if (scortaPrima !== undefined) { mkdirSync(scorta); writeFileSync(join(scorta, "stasera.mp4"), scortaPrima); writeFileSync(join(scorta, "stasera.txt"), "didascalia " + scortaPrima); }
  const r = spawnSync("bash", [resolve("video/pubblica.sh"), scorta], {
    env: { ...process.env, VIDEO_OUT: out, GENERA: genera.replaceAll("OUT", out.replaceAll("\\", "/")) }, encoding: "utf8" });
  const leggi = (d: string, f: string) => (existsSync(join(d, f)) ? readFileSync(join(d, f), "utf8") : null);
  return { status: r.status, out: (f: string) => leggi(out, f), scorta: (f: string) => leggi(scorta, f), stdout: r.stdout + r.stderr };
}

describe("video/pubblica.sh", () => {
  it("video nuovo riuscito: si pubblica e diventa la scorta", () => {
    const r = prova("mkdir -p OUT && printf nuovo > OUT/stasera.mp4 && printf testo > OUT/stasera.txt", "vecchio");
    expect(r.status, r.stdout).toBe(0);
    expect(r.out("stasera.mp4")).toBe("nuovo");
    expect(r.scorta("stasera.mp4")).toBe("nuovo");
    expect(r.scorta("stasera.txt")).toBe("testo");
  });
  it("generazione fallita: torna il video buono di prima ed esce con errore", () => {
    const r = prova("exit 3", "buono");
    expect(r.status).toBe(1);
    expect(r.out("stasera.mp4")).toBe("buono");
    expect(r.out("stasera.txt")).toBe("didascalia buono");
    expect(r.stdout).toContain("rimesso il video");
  });
  it("generazione fallita senza scorta: niente video, esce con errore", () => {
    const r = prova("exit 3");
    expect(r.status).toBe(1);
    expect(r.out("stasera.mp4")).toBeNull();
  });
  it("niente film stasera (uscita 0 senza video): non si rimette la scorta", () => {
    const r = prova("echo niente video stasera", "buono");
    expect(r.status).toBe(0);
    expect(r.out("stasera.mp4")).toBeNull();
  });
});
