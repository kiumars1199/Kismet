// Dec 24: typing a page's own name (kismetodds.com/parlay, /my-bets, /how-it-works) said "This page doesn't exist".
import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import config from "../next.config";
import { MENU_LINKS, MORE_LINKS, TABS } from "@/components/shell/nav";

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
  for (const [typed, page] of [["/plans", "/pricing"], ["/prices", "/pricing"], ["/price", "/pricing"], ["/upgrade", "/pricing"], ["/check-a-bet", "/check"], ["/log-in", "/login"], ["/join", "/signup"]] as const) {
    expect(to(typed)?.destination, typed).toBe(page);
    expect(to(typed)?.permanent, `${typed} can still become a page`).toBe(false);
  }
});

// Dec 29: "Calculators" is in the menu, and kismetodds.com/calculators said "This page doesn't exist"; so did /dashboard and /privacy-policy.
it("every name in the menu works as an address, typed with a capital too", async () => {
  const all = await config.redirects!();
  for (const { href, label } of [...MENU_LINKS, ...MORE_LINKS]) {
    const name = `/${label.toLowerCase().replace(/ /g, "-")}`;
    if (name === href || name === "/plan-and-pricing") continue;
    expect(all.find((r) => r.source === name)?.destination, label).toBe(href);
    expect(lowerCased(name.toUpperCase()), label).toBe(name);
  }
  for (const [typed, page] of [["/dashboard", "/dashboards"], ["/privacy-policy", "/privacy"], ["/terms-of-service", "/terms"], ["/refund", "/refunds"], ["/profile", "/account"]] as const) {
    expect(all.find((r) => r.source === typed)?.destination, typed).toBe(page);
  }
});

// Dec 26: the same addresses typed with capitals ("/Pricing": a phone capitalises the first letter) said "This page doesn't exist".
import { NextRequest } from "next/server";
import { TYPED_PAGES, lowerCased } from "@/lib/typed-address";

it("an address typed with capitals leads to the page: its own name and its short addresses", () => {
  for (const [typed, page] of [["/Pricing", "/pricing"], ["/PRICING", "/pricing"], ["/Signup", "/signup"], ["/Login", "/login"], ["/About", "/about"], ["/Check", "/check"],
    ["/Check/Combo", "/check/combo"], ["/Sign-Up", "/sign-up"], ["/How-It-Works", "/how-it-works"], ["/Plans", "/plans"], ["/Pricing/", "/pricing/"], ["/Invite/ABCDEFGH", "/invite/abcdefgh"]] as const) {
    expect(lowerCased(typed), typed).toBe(page);
  }
});
it("small letters, ids, codes with digits, tokens and anything that is not a page are left alone", () => {
  for (const path of ["/pricing", "/", "/m/kalshi%3AKXNBAGAME-26NOV19LACSAS-SAS", "/M/abc", "/api/Me", "/API/me", "/auth/Callback", "/invite/ABCD1234", "/j/AbCdEf", "/Nope", "/Pricing/a/b",
    "/Pricing.html", "/_next/Static", "/reset-password", "/Admin", "/oauth/Authorize", "/e2e-mock/X"]) {
    expect(lowerCased(path), path).toBeNull();
  }
});
it("every name in the list is a page or a short address for one", async () => {
  const sources = new Set((await config.redirects!()).map((r) => r.source));
  for (const name of TYPED_PAGES) expect(existsSync(`app/${name}/page.tsx`) || sources.has(`/${name}`), name).toBe(true);
});
it("the server sends it on, keeping what follows the question mark", async () => {
  const { middleware } = await import("@/middleware");
  const r = await middleware(new NextRequest("http://localhost/Pricing?utm_source=x"));
  expect(r.status).toBe(307);
  expect(r.headers.get("location")).toBe("http://localhost/pricing?utm_source=x");
});
