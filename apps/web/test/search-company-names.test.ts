// Dec 31: "nvidia" found nothing on Today: it was read as a topic with no bets in it, while 84 open bets name the company.
import { expect, it } from "vitest";
import { typo } from "@/lib/search/index";
import { parse } from "@/lib/search/parse";

it("a company is looked for by its name", () => {
  for (const q of ["nvidia", "NVDA", "google"]) {
    const p = parse(q);
    expect(p.text, q).toHaveLength(1);
    expect(p.topics, q).toBeUndefined();
    expect(p.chips.map((c) => c.kind), q).toEqual(["text"]);
  }
  expect(parse("nvidia stock")).toMatchObject({ text: ["nvidia"], topics: ["finance.stocks"] });
});

it("a word spelled right is not taken for another: squid is not Saudi, nor layoffs playoffs", () => {
  for (const w of ["squid", "layoffs", "execution", "parton", "cotton", "joker", "rogan"]) expect(typo(w), w).toBe(0);
  expect(typo("patroits")).toBeGreaterThan(0);
});
