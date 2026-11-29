import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

// Percorso sconosciuto: nessuna pagina propria, come oggi.
function NotFound() {
  return <p>Pagina non trovata.</p>;
}

// I parametri dell'indirizzo restano testo, così come sono nel link (TanStack di suo li passa a
// JSON.parse: "null" sparirebbe e "1917" diventerebbe un numero). Li legge /proposta/.
const parseSearch = (s: string): Record<string, string> => Object.fromEntries(new URLSearchParams(s));
const stringifySearch = (o: Record<string, unknown>): string => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined) q.set(k, v !== null && typeof v === "object" ? JSON.stringify(v) : String(v));
  const s = q.toString();
  return s ? "?" + s : "";
};

export function getRouter() {
  return createRouter({ routeTree, scrollRestoration: true, trailingSlash: "preserve", defaultNotFoundComponent: NotFound, parseSearch, stringifySearch });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
