// Pagina d'arrivo dei link condivisi ("Stasera guardiamo …"): mostra la proposta che c'è nel link
// (src/lib/condividi.ts) e invita a fare il quiz. Pagine personali ed effimere: niente indice di Google.
import { useEffect, useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { analytics, track } from "../../lib/analytics";
import {
  CANALI, descrizione, leggiProposta, linkProposta, PAGINA, quando, type Canale, type Proposta, type Quando,
} from "../../lib/condividi";
import { loadPlotText } from "../../lib/data";
import { TYW } from "../../lib/genres";
import { IMG } from "../../lib/images";

const SITO = "https://popcorno.it";
// Il pulsante del quiz: la home sa che si arriva da un link condiviso (pagina vista in PostHog).
export const QUIZ = "/?da=condivisione";

export type DatiProposta = { pr: Proposta | null; q: Quando; via: Canale | null; url: string };

// Lo stato della proposta si calcola qui (sul server alla prima visita): "stasera", "in onda ora" o "era in onda".
export function caricaProposta(search: Record<string, unknown>, now: Date): DatiProposta {
  const pr = leggiProposta(search);
  const via = CANALI.find((c) => c === search.via) ?? null;
  return {
    pr,
    q: pr ? quando(pr, now) : { testo: "", passato: false },
    via,
    url: pr ? linkProposta(pr, via ?? "link", SITO) : SITO + PAGINA,
  };
}

// Stili propri della pagina, con i colori della pagina privacy.
const css = `
@font-face{font-family:"Bricolage Grotesque";font-weight:200 800;font-display:swap;src:url(/fonts/bricolage.woff2) format("woff2")}
@font-face{font-family:Figtree;font-weight:400;font-display:swap;src:url(/fonts/figtree-400.woff2) format("woff2")}
@font-face{font-family:Figtree;font-weight:700;font-display:swap;src:url(/fonts/figtree-700.woff2) format("woff2")}
:root{--notte:#151a44;--notte2:#1d2358;--bordo:#2f377a;--luce:#ffb547;--testo:#f3f1ff;--muto:#a3a8da}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--notte);color:var(--testo);font:16px/1.6 Figtree,system-ui,sans-serif}
.wrap{max-width:560px;margin:0 auto;padding:28px 20px 60px}
.top{display:flex;align-items:center;gap:10px;text-decoration:none;color:var(--testo);font:800 22px "Bricolage Grotesque",sans-serif;margin-bottom:24px}
.top img{width:34px;height:34px;border-radius:9px}
.pre{color:var(--luce);font-weight:700;font-size:14px;letter-spacing:.04em;text-transform:uppercase;margin-bottom:12px}
.card{background:var(--notte2);border:1px solid var(--bordo);border-radius:18px;padding:16px;display:flex;gap:16px;align-items:flex-start}
.loc{width:120px;aspect-ratio:2/3;object-fit:cover;border-radius:12px;flex:none;background:linear-gradient(150deg,#614385,#516395)}
h1{font:800 28px/1.1 "Bricolage Grotesque",sans-serif;margin-bottom:8px;overflow-wrap:anywhere}
.quando{font-weight:700;margin-bottom:4px}
.muto{color:var(--muto);font-size:14px}
.plot{color:#dcdcf5;margin-top:16px}
.invito{margin-top:28px;text-align:center}
.invito p{color:#dcdcf5;margin-bottom:14px}
.btn{display:inline-block;background:var(--luce);color:#1a1300;font-weight:700;font-size:17px;padding:14px 24px;border-radius:999px;text-decoration:none}
@media (max-width:420px){.loc{width:96px}h1{font-size:24px}}
`;

// La trama del link; se manca, quella dei file di /data/trame/ (solo i titoli dei cataloghi).
// Mai il segnaposto "Film." / "Serie." di loadPlot: senza trama non si mostra niente.
function Trama({ pr }: { pr: Proposta }) {
  const [txt, setTxt] = useState(pr.d || "");
  useEffect(() => {
    if (pr.d || !pr.id) return;
    let alive = true;
    loadPlotText(pr.id).then((d) => { if (alive && d) setTxt(d); }).catch(() => {});
    return () => { alive = false; };
  }, [pr.id, pr.d]);
  return txt ? <p className="plot">{txt}</p> : null;
}

export function PropostaPagina({ data }: { data: DatiProposta }) {
  const { pr, q, via } = data;
  useEffect(() => {
    analytics.start();
    track("arrivo_condivisione", { titolo: pr?.t ?? null, tipo: pr?.ty ?? null, via, passato: q.passato });
  }, []);
  return (
    <main className="wrap">
      <a className="top" href={QUIZ}><img src="/icons/icon-180.png" alt="" />Popcorno</a>
      {pr ? (
        <>
          <p className="pre">{q.passato ? "Ti avevano proposto" : "Stasera guardiamo"}</p>
          <div className="card">
            {pr.p && <img className="loc" src={IMG(pr.p, 342)} alt={"Locandina di " + pr.t} width={120} height={180} />}
            <div>
              <h1>{pr.t}</h1>
              {q.testo && <p className="quando">{q.testo}</p>}
              <p className="muto">{[pr.ty && TYW[pr.ty], pr.gen].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <Trama pr={pr} />
        </>
      ) : (
        <h1>Cosa guardiamo stasera?</h1>
      )}
      <div className="invito">
        <p>{q.passato ? "Questa proposta è passata, ma stasera c'è altro da vedere." : "Rispondi a poche domande e Popcorno ti propone cosa vedere in TV, in streaming o al cinema."}</p>
        <a className="btn" href={QUIZ}>Trova anche tu cosa guardare stasera</a>
      </div>
    </main>
  );
}

export const Route = createFileRoute("/proposta/")({
  // /proposta (senza barra) rimanda a /proposta/ tenendo la proposta.
  beforeLoad: ({ location }) => {
    if (!location.pathname.endsWith("/")) throw redirect({ href: PAGINA + location.searchStr, statusCode: 301 });
  },
  validateSearch: (s: Record<string, unknown>) => s,
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ deps }) => caricaProposta(deps.search, new Date()),
  head: ({ loaderData }) => {
    const d = loaderData ?? caricaProposta({}, new Date());
    const pr = d.pr;
    const titolo = pr ? `Stasera guardiamo «${pr.t}»` : "Cosa guardiamo stasera?";
    const desc = pr ? descrizione(pr, d.q) : "Trova anche tu cosa guardare stasera su Popcorno.";
    const img = pr?.p
      ? [
          { property: "og:image", content: IMG(pr.p, 500) },
          { property: "og:image:width", content: "500" },
          { property: "og:image:height", content: "750" },
          { property: "og:image:alt", content: "Locandina di " + pr.t },
        ]
      : [{ property: "og:image", content: SITO + "/icons/icon-512.png" }];
    return {
      meta: [
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title: titolo + " – Popcorno" },
        { name: "description", content: desc },
        { name: "robots", content: "noindex" },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: "Popcorno" },
        { property: "og:locale", content: "it_IT" },
        { property: "og:url", content: d.url },
        { property: "og:title", content: titolo },
        { property: "og:description", content: desc },
        ...img,
        { name: "twitter:card", content: "summary" },
      ],
      links: [{ rel: "preconnect", href: "https://image.tmdb.org" }],
      styles: [{ children: css }],
    };
  },
  component: Pagina,
});

function Pagina() {
  return <PropostaPagina data={Route.useLoaderData()} />;
}
