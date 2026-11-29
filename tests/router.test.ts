// @vitest-environment node
import { describe, expect, it } from "vitest";
import { getRouter } from "../src/router";

// I parametri dell'indirizzo restano testo: /proposta/ li legge così come sono nel link.
describe("parametri dell'indirizzo", () => {
  const { parseSearch, stringifySearch } = getRouter().options;
  it("non vengono trasformati in JSON, numeri o booleani", () => {
    expect(parseSearch("?t=null&a=1e3&b=1917&c=true&d=%5B1%5D&e=")).toEqual({ t: "null", a: "1e3", b: "1917", c: "true", d: "[1]", e: "" });
  });
  it("si riscrivono uguali", () => {
    const q = "?t=Il+gladiatore&ora=21%3A30&id=movie%2F98&n=null";
    expect(stringifySearch(parseSearch(q))).toBe(q);
  });
});
