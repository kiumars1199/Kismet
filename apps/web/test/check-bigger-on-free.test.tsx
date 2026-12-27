// @vitest-environment jsdom
// Dec 27: "Want a bigger payout? … Check this instead" under a result. On Free the result above is the day's one check, so the link could
// only ever open "you've used it". With no check left the card says so and points at the plans; with checks left (or unlimited) it links.
import { readFileSync } from "node:fs";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { buildCheck, type CheckResponse } from "@/lib/check/response";
import type { MeResponse } from "@/lib/me";
import type { StoreMarket } from "@/lib/types";

const me: MeResponse = { user: null, tier: "free", status: null, current_period_end: null, cancel_at_period_end: false, demo: false, auth: true, billing: true };
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams("m=1&side=0") }));
vi.mock("next/link", () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a>, useLinkStatus: () => ({ pending: false }) }));
vi.mock("@/lib/me", () => ({ useMe: () => me }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));
import { BIGGER_USED, CheckClient } from "@/components/check/CheckClient";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const all = (JSON.parse(readFileSync("test/fixtures/markets.json", "utf8")) as { markets: StoreMarket[] }).markets;
const answer = (): CheckResponse => {
  for (const m of all) { const c = buildCheck(m, 0, undefined, 10); if (c && !c.result.error && c.result.payout !== null) return c; }
  throw new Error("no bet with a price in the fixtures");
};
const bigger = { id: "999", side_index: 1, question: "Some other bet", pays: 3.2, chance: 0.3, price: 0.29, basis: "" };
const show = async (left: string | null) => {
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(
    url === "/api/check" ? answer() : url.startsWith("/api/check/bigger") ? { bigger } : { words: [] },
  ), url === "/api/check" && left !== null ? { headers: { "x-checks-left": left } } : undefined))));
  await act(async () => { render(<CheckClient />); });
  await waitFor(() => expect(screen.getByTestId("check-bigger")).toBeTruthy());
  return screen.getByTestId("check-bigger");
};

it("Free with the day's check used: no \"Check this instead\"; it says the check is the one above and links to the plans", async () => {
  const card = await show("0");
  expect(card.textContent).toContain("Some other bet pays");   // the suggestion itself is still there to read
  expect(card.textContent).not.toContain("Check this instead");
  expect(screen.getByTestId("check-bigger-used").textContent).toContain(BIGGER_USED);
  expect([...card.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/pricing"]);
});

it.each([["a paid plan (no limit sent)", null], ["a plan with checks left", "2"]])("%s: \"Check this instead\" opens the suggested bet", async (_what, left) => {
  const card = await show(left);
  expect(screen.queryByTestId("check-bigger-used")).toBeNull();
  expect([...card.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["Check this instead", "/check?m=999&side=1"]]);
});
