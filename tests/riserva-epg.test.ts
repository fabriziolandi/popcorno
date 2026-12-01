// @vitest-environment node
// Riserva della guida TV (scripts/riserva_epg.py): se superguidatv non risponde, la prima serata arriva dal file
// XMLTV di epgshare01. Qui un file piccolo scritto a mano, con le stesse stranezze di quello vero.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, describe, expect, it } from "vitest";

const py = process.platform === "win32" ? "python" : "python3";
const dir = mkdtempSync(join(tmpdir(), "riserva-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

// guida.py usa il giorno vero: i programmi sono di oggi (ora italiana)
const OGGI = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date()).replace(/-/g, "");
const p = (ch: string, da: string, a: string, t: string, cats: string[] = [], extra = "") =>
  `<programme start="${OGGI}${da}00 +0100" stop="${OGGI}${a}00 +0100" channel="${ch}"><title>${t}</title>${cats.map((c) => `<category>${c}</category>`).join("")}${extra}</programme>`;
const XML = `<?xml version="1.0" encoding="UTF-8"?><tv>
${p("Rai1.it", "2000", "2030", "Tg1")}${p("Rai1.it", "2030", "2035", "Cinque Minuti")}${p("Rai1.it", "2035", "2130", "Affari tuoi")}${p("Rai1.it", "2130", "2330", "Una finestra vista lago")}
${p("RaiMovie.it", "2110", "2305", "Air - La storia del grande salto")}
${p("Italia.1.it", "2124", "2334", "Mamma, Ho Perso L'aereo", ["Family", "Commedia"])}
${p("Sky.Cinema.Uno.it", "2115", "2305", "Il diavolo veste Prada", ["Film", "Commedia"], "<premiere/>")}
${p("Sky.Atlantic.it", "2115", "2215", "The Day of the Jackal", ["Intrattenimento", "Fiction"])}
${p("Boing.it", "2035", "2100", "Teen Titans Go!", ["Scoperta e avventura"])}
${p("Canale.5.it", "2043", "2245", "Inter Genoa", ["Calcio"])}
${p("Focus.it", "2120", "2214", "Alla Scoperta Dei Deserti", ["Meraviglie della Natura"])}
${p("Rai1.it", "0900", "1000", "Mattina")}
${["Sky.Cinema.Due.it", "Sky.Cinema.Action.it", "Sky.Cinema.Comedy.it", "Sky.Cinema.Drama.it", "Sky.Cinema.Family.it", "Sky.Cinema.Romance.it",
  "Sky.Cinema.Suspense.it", "Sky.Cinema.Collection.it", "Iris.it", "Cine34.it", "Rai4.it", "20.it"].map((ch, i) => p(ch, "2100", "2300", "Film numero " + i, ["Film"])).join("")}
</tv>`;
writeFileSync(join(dir, "it.xml.gz"), gzipSync(XML));

// Esegue codice Python con scripts/ nel percorso e l'ora italiana fissa (+1, come a dicembre).
const run = (code: string, cwd = process.cwd()) =>
  JSON.parse(execFileSync(py, ["-X", "utf8", "-c", `
import sys, types, json, gzip
from datetime import timezone, timedelta, date
TZ = timezone(timedelta(hours=1))
z = types.ModuleType("zoneinfo"); z.ZoneInfo = lambda k: TZ; sys.modules["zoneinfo"] = z
sys.path.insert(0, ${JSON.stringify(join(process.cwd(), "scripts"))})
import riserva_epg
XML = gzip.open(${JSON.stringify(join(dir, "it.xml.gz"))}).read()
${code}`], { encoding: "utf8", cwd }));

describe("scripts/riserva_epg.py", () => {
  it("la serata per canale, con le etichette di superguidatv", () => {
    const bl = run(`print(json.dumps(riserva_epg.programmi(XML, date(int(${JSON.stringify(OGGI)}[:4]), int(${JSON.stringify(OGGI)}[4:6]), int(${JSON.stringify(OGGI)}[6:])), TZ)))`);
    expect(bl.rai1).toEqual([["20:00", "Tg1", "", []], ["20:30", "Cinque Minuti", "", []],
      ["20:35", "Affari tuoi", "Intrattenimento", []], ["21:30", "Una finestra vista lago", "Intrattenimento", []]]);
    expect(bl.raimovie[0][2]).toBe("Film");        // senza categoria, canale di film e lungo
    expect(bl.i1[0][2]).toBe("Film");              // solo il genere, lungo
    expect(bl.skycin1[0]).toEqual(["21:15", "Il diavolo veste Prada", "Film", ["Prima TV"]]);
    expect(bl.skyatlantic[0][2]).toBe("Serie TV");
    expect(bl.boing[0][2]).toBe("Cartoni");
    expect(bl.c5[0][2]).toBe("Sport");
    expect(bl.focus[0][2]).toBe("Documentario");
    expect(JSON.stringify(bl)).not.toContain("Mattina"); // solo dalle 18 alle 3
  });
});

describe("guida.py con superguidatv irraggiungibile", () => {
  it("usa la riserva e lo scrive tra le fonti", () => {
    const out = mkdtempSync(join(dir, "sito-"));
    run(`
import guida
guida.fetch = lambda url: ""
riserva_epg.scarica = lambda url=None: XML
guida.main()
print("1")`, out);
    const tv = JSON.parse(readFileSync(join(out, "public/data/tv.json"), "utf8"));
    const meta = JSON.parse(readFileSync(join(out, "public/data/meta.json"), "utf8"));
    expect(meta.fonti[0]).toBe("epgshare01.online (riserva)");
    expect(tv.map((x: { t: string }) => x.t)).toEqual(expect.arrayContaining(["Affari tuoi", "Il diavolo veste Prada", "Alla Scoperta Dei Deserti"]));
    expect(tv.map((x: { t: string }) => x.t)).not.toContain("Tg1");
  });
});
