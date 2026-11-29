// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const track = vi.fn();
vi.mock("../src/lib/analytics", async (orig) => ({
  ...(await orig<typeof import("../src/lib/analytics")>()),
  track,
  analytics: { start: vi.fn(), track, isOptedOut: () => false, setOptOut: vi.fn() },
}));

const { Route, PropostaPagina, caricaProposta } = await import("../src/routes/proposta/index");

const search = { t: "Il gladiatore", ty: "film", s: "rai1", ora: "21:30", il: "2026-11-29", id: "movie/98", p: "/ty8TGRuvJLPUmAR1H1nRIsgwvim.jpg", gen: "Azione", da: "condivisione", via: "whatsapp" };
const prima = new Date("2026-11-29T18:00:00+01:00");
const dopo = new Date("2026-12-04T18:00:00+01:00");
const meta = (head: { meta: Record<string, string>[] }, k: string) =>
  head.meta.find((m) => m.property === k || m.name === k)?.content;
const head = (data: ReturnType<typeof caricaProposta>) => (Route.options.head as any)({ loaderData: data });

beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => new Response("{}"))); });
afterEach(() => { cleanup(); track.mockReset(); vi.unstubAllGlobals(); });

describe("pagina d'arrivo /proposta/", () => {
  it("non va indicizzata", () => {
    expect(meta(head(caricaProposta(search, prima)), "robots")).toBe("noindex");
    expect(meta(head(caricaProposta({}, prima)), "robots")).toBe("noindex");
  });

  it("ha l'anteprima Open Graph con la locandina TMDB", () => {
    const h = head(caricaProposta(search, prima));
    expect(meta(h, "og:title")).toBe("Stasera guardiamo «Il gladiatore»");
    expect(meta(h, "og:description")).toBe("Stasera alle 21:30 su Rai 1 · Azione. Trova anche tu cosa guardare stasera su Popcorno.");
    expect(meta(h, "og:image")).toBe("https://image.tmdb.org/t/p/w500/ty8TGRuvJLPUmAR1H1nRIsgwvim.jpg");
    expect(meta(h, "og:image:width")).toBe("500");
    expect(meta(h, "og:image:height")).toBe("750");
    expect(meta(h, "og:url")).toMatch(/^https:\/\/popcorno\.it\/proposta\/\?t=Il\+gladiatore&/);
    expect(meta(h, "og:site_name")).toBe("Popcorno");
    expect(h.meta.some((m: any) => m.title === "Stasera guardiamo «Il gladiatore» – Popcorno")).toBe(true);
  });

  it("senza locandina usa l'icona di Popcorno", () => {
    const h = head(caricaProposta({ t: "Report", s: "rai3" }, prima));
    expect(meta(h, "og:image")).toBe("https://popcorno.it/icons/icon-512.png");
  });

  it("mostra la proposta e invita al quiz", () => {
    const { container } = render(<PropostaPagina data={caricaProposta(search, prima)} />);
    expect(container.querySelector("h1")!.textContent).toBe("Il gladiatore");
    expect(container.textContent).toContain("Stasera alle 21:30 su Rai 1");
    expect(container.querySelector("img.loc")!.getAttribute("src")).toBe("https://image.tmdb.org/t/p/w342/ty8TGRuvJLPUmAR1H1nRIsgwvim.jpg");
    const cta = container.querySelector("a.btn")!;
    expect(cta.textContent).toBe("Trova anche tu cosa guardare stasera");
    expect(cta.getAttribute("href")).toBe("/?da=condivisione");
  });

  it("giorni dopo mostra comunque il titolo e dice che era in onda", () => {
    const { container } = render(<PropostaPagina data={caricaProposta(search, dopo)} />);
    expect(container.querySelector("h1")!.textContent).toBe("Il gladiatore");
    expect(container.textContent).toContain("Era in onda il 29 novembre alle 21:30 su Rai 1");
    expect(container.querySelector("a.btn")).not.toBeNull();
  });

  it("con un link rotto invita solo al quiz", () => {
    const { container } = render(<PropostaPagina data={caricaProposta({ t: "" }, prima)} />);
    expect(container.querySelector("h1")!.textContent).toBe("Cosa guardiamo stasera?");
    expect(container.querySelector("a.btn")!.getAttribute("href")).toBe("/?da=condivisione");
  });

  it("mostra la trama del link, senza aspettare i file delle trame", () => {
    const { container } = render(<PropostaPagina data={caricaProposta({ ...search, d: "Roma, 180 d.C." }, prima)} />);
    expect(container.querySelector(".plot")!.textContent).toBe("Roma, 180 d.C.");
  });

  it("non mostra mai il segnaposto «Film.» o «Serie.» quando la trama non c'è", async () => {
    // Un film in sala che non è in nessun catalogo: nessuna trama nei file di /data/trame/.
    const { container } = render(<PropostaPagina data={caricaProposta({ t: "Wicked", ty: "cinema", s: "cinema", id: "movie/402431" }, prima)} />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await act(async () => {});
    expect(container.querySelector(".plot")).toBeNull();
    expect(container.textContent).not.toMatch(/Serie\.|Film\./);
  });

  it("senza trama nel link la legge dai file di /data/trame/", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ m1: "La trama vera." }))));
    const { container } = render(<PropostaPagina data={caricaProposta({ t: "Uno", ty: "cinema", id: "movie/1" }, prima)} />);
    await waitFor(() => expect(container.querySelector(".plot")?.textContent).toBe("La trama vera."));
  });

  it("registra l'arrivo da un link condiviso", () => {
    render(<PropostaPagina data={caricaProposta(search, dopo)} />);
    expect(track).toHaveBeenCalledWith("arrivo_condivisione", { titolo: "Il gladiatore", tipo: "film", via: "whatsapp", passato: true });
  });
});
