// Pricing said things the product does not do (independent read, Jan 1).
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { MAX_LEGS } from "@/lib/combos";
import { PARLAY_POINT, PLANS, SHORT } from "@/components/pricing/plan-copy";
import { SAME_FOR_EVERYONE, sameForEveryone } from "@/lib/proof";

it("Premium's parlay line names the builder's real limit, on the card and in the full list", () => {
  expect(PARLAY_POINT).toBe(`Parlays: build your own, up to ${MAX_LEGS} bets`);
  expect(SHORT.premium).toContain(PARLAY_POINT);
  expect(PLANS.find((p) => p.id === "premium")!.points).toContain(PARLAY_POINT);
  expect(JSON.stringify([PLANS, SHORT])).not.toMatch(/as many bets as you like/);
});

it("'is this advice?' on Pricing: only Polymarket's prices come later on Free, and only when a delay is set", () => {
  expect(sameForEveryone(15)).toBe("The bets are picked the same way for everyone, never from your own bets. Free shows fewer of them, with Polymarket prices a little later.");
  expect(sameForEveryone(0)).toBe("The bets are picked the same way for everyone, never from your own bets. Free shows fewer of them.");
  expect(SAME_FOR_EVERYONE).toContain("picked the same way for everyone");
});

it("the page reads Free's row limit from the site setting and sends 'cancel' through Log in", () => {
  const page = readFileSync("app/pricing/page.tsx", "utf8");
  expect(page).not.toContain("Top 10 rows");
  expect(page).toContain("`Top ${freeRows} ${freeRows === 1 ? \"row\" : \"rows\"}`");
  expect(page).not.toContain('href="/account"');
  expect(page).toContain("ACCOUNT_VIA_LOGIN");
});
