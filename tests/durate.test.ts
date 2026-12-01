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
      durate.da_scheda("m1", {"id": 1, "runtime": 148, "belongs_to_collection": {"id": 230}}),
      durate.da_scheda("m1", {"id": 1, "runtime": None, "belongs_to_collection": None}),
      durate.da_scheda("t2", {"id": 2, "episode_run_time": [52, 60]}),
      durate.da_scheda("t2", {"id": 2, "episode_run_time": [], "last_episode_to_air": {"runtime": 41}}),
      durate.da_scheda("t2", {}),
    ]))`)).toEqual([[148, 230], [0, 0], 52, 41, null]);
  });

  it("legge solo i titoli che mancano, i primi nell'ordine dato, fino al limite", () => {
    const r = pyJson(`
lette = []
def leggi(k):
    lette.append(k)
    return {} if k == "m5" else {"id": 1, "runtime": 90}
cache = {"m1": [100, 0]}
n = durate.completa(["m1", "m2", "m2", "t3", "m5", "m6"], cache, leggi, 3, thread=1)
print(json.dumps({"n": n, "lette": lette, "cache": cache}))`);
    expect(r.n).toBe(3);
    expect(r.lette).toEqual(["m2", "t3", "m5"]);
    // m5 non letta (errore): resta fuori dalla cache e si riprova la volta dopo
    expect(r.cache).toEqual({ m1: [100, 0], m2: [90, 0], t3: 0 });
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

describe("saghe per le maratone (scripts/durate.py)", () => {
  it("i film salvati con la sola durata si rileggono per sapere la saga", () => {
    const r = pyJson(`
cache = {"m1": 100, "t2": 45}
lette = []
n = durate.completa(["m1", "t2"], cache, lambda k: lette.append(k) or {"id": 1, "runtime": 100, "belongs_to_collection": {"id": 9}}, 10, thread=1)
print(json.dumps([n, lette, cache, durate.durata(cache, "m1"), durate.durata({"m1": 100}, "m1"), durate.saga(cache, "m1")]))`);
    expect(r).toEqual([1, ["m1"], { m1: [100, 9], t2: 45 }, 100, 100, 9]);
  });

  it("legge le saghe mancanti o vecchie di 30 giorni", () => {
    const r = pyJson(`
cache = {"c1": {"n": "Vecchia", "p": "", "parti": [], "agg": "2026-10-01"}, "c2": {"n": "Fresca", "p": "", "parti": [], "agg": "2026-11-20"}}
lette = []
def leggi(i):
    lette.append(i)
    return {"id": i, "name": "Saga %d" % i, "poster_path": "/p.jpg", "parts": [{"id": 10, "title": "Uno", "release_date": "2001-12-19"}]}
durate.completa_saghe([1, 2, 3, 3], cache, leggi, "2026-12-01", 10, thread=1)
print(json.dumps([lette, cache["c3"]]))`);
    expect(r).toEqual([[1, 3], { n: "Saga 3", p: "/p.jpg", parti: [[10, "Uno", "2001-12-19"]], agg: "2026-12-01" }]);
  });

  it("si propone una saga con almeno 2 film usciti e i primi 2 su una piattaforma", () => {
    const r = pyJson(`
riga = lambda i, t, v=8, vc=5000, pop=50: [i, 0, t, "2001", v, [12, 14], pop, "/x.jpg", vc, "en", 0]
cataloghi = {"prime": [riga(1, "La Compagnia"), riga(2, "Le due torri", pop=80)], "netflix": [riga(2, "Le due torri", pop=80), riga(4, "Padrino")]}
cache = {"m1": [178, 100], "m2": [179, 100], "m4": [175, 200],
  "c100": {"n": "Anelli", "p": "/a.jpg", "parti": [[3, "Il ritorno del re", "2003-12-17"], [1, "La Compagnia", "2001-12-19"], [2, "Le due torri", "2002-12-18"], [9, "Futuro", "2030-01-01"], [8, "Senza data", ""]], "agg": "2026-12-01"},
  "c200": {"n": "Padrino", "p": "", "parti": [[4, "Padrino", "1972-03-14"], [5, "Padrino II", "1974-12-12"]], "agg": "2026-12-01"}}
print(json.dumps(durate.saghe(cataloghi, cache, "2026-12-01")))`);
    // Il Padrino: il secondo film non è in nessun catalogo, quindi niente maratona
    expect(r).toEqual([{
      id: 100, n: "Anelli", p: "/a.jpg", f: [
        [1, "La Compagnia", "2001", 178, 8, 5000, [12, 14], 50, ["prime"]],
        [2, "Le due torri", "2002", 179, 8, 5000, [12, 14], 80, ["prime", "netflix"]],
        [3, "Il ritorno del re", "2003", 0, 0, 0, [], 0, []],
      ],
    }]);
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
