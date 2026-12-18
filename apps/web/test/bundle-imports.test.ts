// The home page's first-load JS budget (scripts/perf/landing-js.mjs, 150 kB): lib/betFigures (cards) and lib/parlay (the global
// combo tray) print multipliers through the tiny lib/mult. Importing lib/kalshiHome from them pulled its title parsers into
// every page and put / over budget (Dec 12).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("small modules stay small", () => {
  for (const f of ["lib/betFigures.ts", "lib/parlay.ts", "lib/mult.ts"])
    it(`${f} does not import lib/kalshiHome`, () => expect(readFileSync(f, "utf8")).not.toMatch(/from "@\/lib\/kalshiHome"/));
});
