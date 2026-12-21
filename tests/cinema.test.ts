// @vitest-environment node
// Orari dei cinema (scripts/cinema.py): la seconda fonte mymovies.it e l'unione con movieplayer.it senza doppioni.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const py = process.platform === "win32" ? "python" : "python3";
const run = (code: string) =>
  JSON.parse(execFileSync(py, ["-X", "utf8", "-c", `
import sys, json
sys.path.insert(0, ${JSON.stringify(join(process.cwd(), "scripts"))})
import cinema
${code}`], { encoding: "utf8" }));

// Una pagina sala di mymovies ridotta all'osso, con la stessa struttura di quella vera.
const blocco = (t: string, orari: string[]) => `
<div class="schedine-titolo">
  <a href="https://www.mymovies.it/film/2026/x/" title="${t}">${t.toUpperCase()}</a>
</div>
<div class="mm-line-height-130 schedine-lancio">Trama.</div>
${orari.map((o) => `<div class="mm-btn"><span class="mm-medium mm-weight-700">${o}</span><br /></div>`).join("\n")}`;
const PAGINA = `<html><head><title>Cinema Eplanet Ariston Catania | MYmovies.it</title></head><body>
<p>Via Balduino, 15 - Catania. Consultabile gratuitamente online</p>
${blocco("Dune - Parte Tre", ["18:30", "21:45", "18:30"])}
${blocco("Nella gioia e nel dolore", ["16:30"])}
${blocco("Film senza orari oggi", [])}
</body></html>`;

const sala = (n: string, f: [string, string[]][]) => ({ n, f: f.map(([t, o]) => ({ t, o })) });

describe("scripts/cinema.py", () => {
  it("legge nome, indirizzo e film con orari dalla pagina sala di mymovies", () => {
    const [nome, ind, film] = run(`print(json.dumps(cinema.parse_mm_sala(${JSON.stringify(PAGINA)})))`);
    expect(nome).toBe("Eplanet Ariston Catania");
    expect(ind).toBe("Via Balduino, 15 - Catania");
    expect(film).toEqual([{ t: "Dune - Parte Tre", o: ["18:30", "21:45"] }, { t: "Nella gioia e nel dolore", o: ["16:30"] }]);
  });

  it("unisce le due fonti: la stessa sala una volta sola, con la copia più completa", () => {
    const mp = [sala("Cinema King Catania", [["Dune: Parte Tre", ["18:00"]]]), sala("Cinema Odeon Catania", [["Avatar", ["20:00"]]])];
    const mm = [
      sala("King Multisala Cinestudio Catania", [["Dune - Parte Tre", ["18:00", "21:00"]]]),
      sala("Eplanet Ariston Catania", [["Dune - Parte Tre", ["18:30"]]]),
    ];
    const u = run(`print(json.dumps(cinema.unisci(${JSON.stringify(mp)}, ${JSON.stringify(mm)}, "Catania")))`);
    expect(u.map((x: { n: string }) => x.n)).toEqual(["King Multisala Cinestudio Catania", "Cinema Odeon Catania", "Eplanet Ariston Catania"]);
  });

  it("le sale della stessa catena con gli stessi orari restano separate", () => {
    const stessi: [string, string[]][] = [["Avengers", ["18:00", "21:00"]], ["Dune", ["17:00", "20:30"]]];
    const u = run(`print(json.dumps(cinema.unisci(${JSON.stringify([sala("Uci Cinemas Roma Est Roma", stessi)])}, ${JSON.stringify([sala("Uci Cinemas Porta di Roma Roma", stessi)])}, "Roma")))`);
    expect(u).toHaveLength(2);
  });

  it("lo stesso film ha lo stesso titolo in tutte le città: vince la forma più usata, non quella maiuscola", () => {
    const tutte = [
      [sala("A", [["Dune: Parte Tre", ["18:00"]]]), sala("B", [["DUNE: PARTE TRE", ["19:00"]]]), sala("D", [["DUNE: PARTE TRE", ["17:00"]]])],
      [sala("C", [["Dune - Parte Tre", ["20:00"]]]), sala("E", [["SUCCEDERÀ QUESTA NOTTE", ["21:00"]]])],
    ];
    const r = run(`t = ${JSON.stringify(tutte)}\ncinema.titoli_comuni(t)\nprint(json.dumps(t))`);
    expect(r[0][1].f[0].t).toBe("Dune: Parte Tre");
    expect(r[1][0].f[0].t).toBe("Dune: Parte Tre");
    expect(r[1][1].f[0].t).toBe("Succederà questa notte");
  });

  it("The Space: solo gli spettacoli di oggi, in ordine, senza film vuoti", () => {
    const s = (inizio: string) => ({ startTime: inizio });
    const dati = { result: [
      { filmTitle: "AVENGERS: DOOMSDAY", showingGroups: [
        { date: "2026-12-26T00:00:00", sessions: [s("2026-12-26T21:00:00"), s("2026-12-26T17:30:00"), s("2026-12-26T21:00:00")] },
        { date: "2026-12-27T00:00:00", sessions: [s("2026-12-27T16:00:00")] }] },
      { filmTitle: "SOLO DOMANI", showingGroups: [{ date: "2026-12-27T00:00:00", sessions: [s("2026-12-27T18:00:00")] }] },
    ] };
    expect(run(`print(json.dumps(cinema.parse_space(${JSON.stringify(dati)}, "2026-12-26")))`))
      .toEqual([{ t: "AVENGERS: DOOMSDAY", o: ["17:30", "21:00"] }]);
  });

  it("The Space già presente su movieplayer: una sala sola, anche con nomi diversi", () => {
    const mp = [sala("The Space Cinema Barilla Center  Parma", [["Dune", ["18:00", "21:00"]], ["Avatar", ["17:00"]]]),
      sala("The Space Cinema Cinecity Campus  Parma", [["Dune", ["16:00"]], ["Exit 8", ["22:00"]]])];
    const ts = [sala("The Space Cinema Parma Centro", [["DUNE", ["18:00", "21:00"]], ["AVATAR", ["17:00"]], ["Jumanji", ["15:00"]]])];
    const u = run(`print(json.dumps(cinema.unisci(${JSON.stringify(mp)}, ${JSON.stringify(ts)}, "Parma")))`);
    expect(u.map((x: { n: string }) => x.n)).toEqual(["The Space Cinema Parma Centro", "The Space Cinema Cinecity Campus  Parma"]);
  });

  it("due The Space nella stessa provincia restano due; il solo nome della città non basta per unire", () => {
    const orari: [string, string[]][] = [["Dune", ["17:00", "20:30"]], ["Avengers", ["18:00", "21:00"]]];
    const mp = [sala("The Space Cinema Torino - Parco Dora Torino", [...orari, ["Exit 8", ["22:00"]]])];
    const ts = [sala("The Space Cinema Beinasco", [["Dune", ["17:00", "20:30"]], ["Salute", ["16:00"]]]),
      sala("The Space Cinema Torino", [...orari, ["Exit 8", ["22:00"]]])];
    const u = run(`print(json.dumps(cinema.unisci(${JSON.stringify(mp)}, ${JSON.stringify(ts)}, "Torino")))`);
    expect(u.map((x: { n: string }) => x.n)).toEqual(["The Space Cinema Torino - Parco Dora Torino", "The Space Cinema Beinasco"]);
    const fi = run(`print(json.dumps(cinema.unisci(${JSON.stringify([sala("Uci Cinemas Firenze Firenze", orari)])}, ${JSON.stringify([sala("The Space Cinema Firenze", orari)])}, "Firenze")))`);
    expect(fi).toHaveLength(2);
  });

  it("ogni sala The Space ha una provincia tra quelle del sito", () => {
    const r = run(`
import os
citta = json.load(open(os.path.join(${JSON.stringify(join(process.cwd(), "scripts"))}, "citta.json"), encoding="utf-8"))
print(json.dumps(sorted({p for p, _ in cinema.SPACE_PROVINCE.values()} - set(citta))))`);
    expect(r).toEqual([]);
  });
});
