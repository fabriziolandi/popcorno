// Video "Stasera in TV" (4/12/2026): dalla guida di oggi al video e alla didascalia, in un comando.
//   npx tsx video/genera.ts [public/data/oggi.json]
// Scrive VIDEO_OUT/stasera.mp4 e stasera.txt (di default public/video/). Senza almeno 2 film adatti non c'è video:
// i file vecchi si cancellano (un video di ieri sarebbe falso) e si esce con 0.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { leggiOrari } from "./orari";
import { copione } from "./scegli";

const VIDEO = dirname(fileURLToPath(import.meta.url));
const RADICE = resolve(VIDEO, "..");
const oggi = resolve(process.argv[2] || join(RADICE, "public/data/oggi.json"));
const out = resolve(process.env.VIDEO_OUT || join(RADICE, "public/video"));
const FONT = ["bricolage.woff2", "figtree-500.woff2", "figtree-700.woff2", "vt323.woff2"];
const win = process.platform === "win32";

function lancia(cmd: string, args: string[], cwd: string) {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: win });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")}: uscito con ${r.status}`);
}

mkdirSync(out, { recursive: true });
for (const f of ["stasera.mp4", "stasera.txt"]) rmSync(join(out, f), { force: true });

// Gli orari dei cinema (per il venerdì) stanno accanto a oggi.json; se mancano, il venerdì torna "Stasera in TV".
const c = copione(JSON.parse(readFileSync(oggi, "utf8")), leggiOrari(join(dirname(oggi), "cinema")));
if (!c) {
  console.log("niente video stasera: meno di 2 film adatti in prima serata");
  process.exit(0);
}
const pub = join(VIDEO, "public");
mkdirSync(join(pub, "fonts"), { recursive: true });
for (const f of FONT) copyFileSync(join(RADICE, "public/fonts", f), join(pub, "fonts", f));
writeFileSync(join(pub, "copione.json"), JSON.stringify(c, null, 1));

lancia(win ? "python" : "python3", ["-X", "utf8", join(VIDEO, "voce.py"), join(pub, "copione.json"), join(pub, "voce")], RADICE);
lancia("npx", ["remotion", "render", "src/index.ts", "Stasera", "out/stasera.mp4", "--log=error"], VIDEO);

copyFileSync(join(VIDEO, "out/stasera.mp4"), join(out, "stasera.mp4"));
writeFileSync(join(out, "stasera.txt"), c.didascalia + "\n");
console.log(`video di stasera pronto: ${join(out, "stasera.mp4")}`);
