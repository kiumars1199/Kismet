// Dec 24: typing a page's own name (kismetodds.com/parlay, /my-bets, /how-it-works) said "This page doesn't exist".
import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import config from "../next.config";
import { TABS } from "@/components/shell/nav";

it("every tab's name works as an address, and every short address leads to a real page", async () => {
  const all = await config.redirects!();
  const to = (path: string) => all.find((r) => r.source === path)?.destination;
  for (const t of TABS) expect(to(`/${t.label.toLowerCase().replace(/ /g, "-")}`), t.label).toBe(t.href);
  for (const r of all.filter((x) => !x.source.includes(":"))) {
    expect(existsSync(`app${r.destination === "/" ? "" : r.destination}/page.tsx`), r.destination).toBe(true);
    expect(existsSync(`app${r.source}/page.tsx`), `${r.source} is a page of its own`).toBe(false);
  }
});

// Dec 25: the guesses for the page that sells, the checker under its menu name, and "log-in" beside "sign-in".
it("the usual guesses for Pricing, Check a bet and Log in lead there", async () => {
  const all = await config.redirects!();
  const to = (path: string) => all.find((r) => r.source === path);
  for (const [typed, page] of [["/plans", "/pricing"], ["/prices", "/pricing"], ["/price", "/pricing"], ["/upgrade", "/pricing"], ["/check-a-bet", "/check"], ["/log-in", "/login"]] as const) {
    expect(to(typed)?.destination, typed).toBe(page);
    expect(to(typed)?.permanent, `${typed} can still become a page`).toBe(false);
  }
});
