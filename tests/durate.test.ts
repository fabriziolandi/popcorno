// @vitest-environment node
// Durate dei cataloghi completi (scripts/durate.py) e lettura nell'app (fromRow).
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { fromRow, loadPalinsesto } from "../src/lib/data";
import { candidates } from "../src/lib/scoring";
import { DEFAULT_STATE } from "../src/lib/state";

const py = process.platform === "win32" ? "python" : "python3";
// Esegue codice Python con scripts/durate.py importato come `durate`; restituisce il JSON stampato.
const pyJson = (code: string) =>
  JSON.parse(execFileSync(py, ["-X", "utf8", "-c", `import sys, json; sys.path.insert(0, "scripts"); import durate\n${code}`], { encoding: "utf8" }));

describe("scripts/durate.py", () => {
  it("durata di film e serie dalla scheda TMDB; None se la lettura è fallita", () => {
    expect(pyJson(`print(json.dumps([
      durate.da_scheda("m1", {"id": 1, "runtime": 148}),
      durate.da_scheda("m1", {"id": 1, "runtime": None}),
      durate.da_scheda("t2", {"id": 2, "episode_run_time": [52, 60]}),
      durate.da_scheda("t2", {"id": 2, "episode_run_time": [], "last_episode_to_air": {"runtime": 41}}),
      durate.da_scheda("t2", {}),
    ]))`)).toEqual([148, 0, 52, 41, null]);
  });

  it("legge solo i titoli che mancano, i primi nell'ordine dato, fino al limite", () => {
    const r = pyJson(`
lette = []
def leggi(k):
    lette.append(k)
    return {} if k == "m5" else {"id": 1, "runtime": 90}
cache = {"m1": 100}
n = durate.completa(["m1", "m2", "m2", "t3", "m5", "m6"], cache, leggi, 3, thread=1)
print(json.dumps({"n": n, "lette": lette, "cache": cache}))`);
    expect(r.n).toBe(3);
    expect(r.lette).toEqual(["m2", "t3", "m5"]);
    // m5 non letta (errore): resta fuori dalla cache e si riprova la volta dopo
    expect(r.cache).toEqual({ m1: 100, m2: 90, t3: 0 });
  });

  it("salva solo i titoli ancora nei cataloghi e ricarica la cache", () => {
    const r = pyJson(`
import tempfile, os
p = os.path.join(tempfile.mkdtemp(), "sotto", "durate.json")
durate.salva(p, {"m1": 100, "m9": 80, "t2": 45}, ["m1", "t2"])
print(json.dumps([durate.carica(p), durate.carica(p + ".manca")]))`);
    expect(r).toEqual([{ m1: 100, t2: 45 }, {}]);
  });
});

describe("durata nell'app", () => {
  it("fromRow legge la durata (undicesimo campo); senza resta 0", async () => {
    globalThis.fetch = (async () => new Response("{}", { status: 404 })) as typeof fetch;
    await loadPalinsesto();
    expect(fromRow("netflix", [11, 0, "Lungo", 2020, 7, [18], 50, "", 900, "it", 175])!.dur).toBe(175);
    expect(fromRow("netflix", [12, 0, "Senza durata", 2020, 7, [18], 50, "", 900, "it"])!.dur).toBe(0);
    expect(fromRow("netflix", [13, 1, "Serie", 2020, 7, [18], 50, "", 900, "it", 0])!.dur).toBe(0);
  });

  it("con un'ora e mezza i film lunghi del catalogo non si propongono", async () => {
    globalThis.fetch = (async () => new Response("{}", { status: 404 })) as typeof fetch;
    const pal = await loadPalinsesto();
    const extra = [
      fromRow("netflix", [21, 0, "Il padrino", 1972, 8.7, [18, 80], 90, "", 20000, "en", 175])!,
      fromRow("netflix", [22, 0, "Commedia breve", 2020, 7.2, [35], 60, "", 3000, "it", 88])!,
      fromRow("netflix", [23, 1, "Serie lunga", 2020, 8, [35], 60, "", 3000, "it", 120])!,
    ];
    const st = { ...structuredClone(DEFAULT_STATE), tempo: "90", subs: ["netflix"], chi: "solo" as const };
    const t = candidates(pal, st, { extra }).map((x) => x.it.t);
    expect(t).toContain("Commedia breve");
    expect(t).toContain("Serie lunga"); // le serie si guardano a episodi
    expect(t).not.toContain("Il padrino");
  });
});
