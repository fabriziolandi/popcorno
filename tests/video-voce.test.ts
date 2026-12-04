// Video "Stasera in TV" (4/12/2026): video/voce.py legge il copione e scrive le durate. edge-tts è finto:
// "dice" sempre 1 secondo di silenzio (tests/fixtures/silenzio-1s.mp3), o fallisce sempre se FALLISCI=1.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const py = process.platform === "win32" ? "python" : "python3";
const SILENZIO = resolve("tests/fixtures/silenzio-1s.mp3");

function preparaFinto() {
  const dir = mkdtempSync(join(tmpdir(), "voce-"));
  mkdirSync(join(dir, "finto"));
  writeFileSync(join(dir, "finto", "edge_tts.py"), `
import os, shutil
class Communicate:
    def __init__(self, text, voice, rate="+0%"):
        self.text, self.voice, self.rate = text, voice, rate
    async def save(self, path):
        if os.environ.get("FALLISCI") == "1":
            raise RuntimeError("servizio non raggiungibile")
        shutil.copy(${JSON.stringify(SILENZIO)}, path)
`);
  const cop = { data: "2026-12-04", didascalia: "", scene: [
    { id: "gancio", voce: "Ciao.", testo: "Ciao" }, { id: "finale", voce: "Ciao ciao.", testo: "popcorno.it" }] };
  writeFileSync(join(dir, "copione.json"), JSON.stringify(cop));
  return dir;
}
const lancia = (dir: string, env: Record<string, string> = {}) =>
  spawnSync(py, ["-X", "utf8", resolve("video/voce.py"), join(dir, "copione.json"), join(dir, "voce")], {
    env: { ...process.env, PYTHONPATH: join(dir, "finto"), ...env }, encoding: "utf8" });

describe("video/voce.py", () => {
  it("un mp3 per scena e la durata di ognuna (audio + 0,35 s)", () => {
    const dir = preparaFinto();
    const r = lancia(dir);
    expect(r.status, r.stderr).toBe(0);
    const cop = JSON.parse(readFileSync(join(dir, "copione.json"), "utf8"));
    for (const s of cop.scene) {
      expect(existsSync(join(dir, "voce", `${s.id}.mp3`))).toBe(true);
      expect(s.durata).toBeGreaterThan(1.3);
      expect(s.durata).toBeLessThan(1.45);
    }
  });
  it("se la voce non risponde esce con 2 e lascia il copione com'era", () => {
    const dir = preparaFinto();
    const prima = readFileSync(join(dir, "copione.json"), "utf8");
    const r = lancia(dir, { FALLISCI: "1" });
    expect(r.status).toBe(2);
    expect(readFileSync(join(dir, "copione.json"), "utf8")).toBe(prima);
  });
  it("mutagen è installato", () => {
    expect(() => execFileSync(py, ["-c", "import mutagen"])).not.toThrow();
  });
});
