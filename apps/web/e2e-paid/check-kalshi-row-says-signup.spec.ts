// Check a bet, signed out: a Kalshi row opens that bet's page, which asks for a free account first. Nothing on the row said so, and the
// page above it had just said a check is free (walk-through, Jan 1). The row says it; signed in, it says nothing.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("signed out: a Kalshi row says it opens after a free sign-up, from its first paint and read after the bet's side; the tap does go there", async ({ page, request }) => {
  // a search that is known to hold a Kalshi bet, whatever today's data is: the name of one from the API
  const list = (await (await request.get("/api/check/search?q=NBA&kalshi=1")).json()) as { markets?: { id: string }[] };
  const one = (list.markets ?? []).find((h) => h.id.startsWith("kalshi:"));
  test.skip(!one, "no Kalshi bet in this data");
  // /api/me never answers: the line must not wait for it
  await page.route("**/api/me", () => new Promise(() => {}));
  await page.goto(`/check?find=${encodeURIComponent("NBA")}`);
  const rows = page.locator("[data-check-hit]");
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  const kalshi = rows.filter({ has: page.getByTestId("check-hit-signup") });
  await expect(kalshi.first().getByTestId("check-hit-signup")).toHaveText("Opens after a free sign-up");
  // read in order: the bet, its side, then the note
  expect((await kalshi.first().innerText()).replace(/\s+/g, " ")).toMatch(/Kalshi Opens after a free sign-up$/);
  // the note sits under the title, and the row's arrow is still at the right edge of the first line
  const box = await kalshi.first().evaluate((el) => {
    const t = el.querySelector('[data-testid="check-hit-title"]')!.getBoundingClientRect(), n = el.querySelector('[data-testid="check-hit-signup"]')!.getBoundingClientRect();
    return { under: n.top >= t.bottom - 1, left: Math.abs(n.left - t.left) };
  });
  expect(box.under).toBe(true);
  expect(box.left).toBeLessThanOrEqual(1);
  for (const r of await rows.all()) if (!(await r.innerText()).includes("Kalshi")) await expect(r.getByTestId("check-hit-signup")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  await page.unroute("**/api/me");
  await kalshi.first().click();
  await expect(page).toHaveURL(/\/signup\?next=/, { timeout: 30_000 });
});
