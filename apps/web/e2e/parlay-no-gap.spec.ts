// Dec 24: a finished two-bet parlay had 220 px of nothing between it and the footer on a phone.
import { expect, test, type Page } from "@playwright/test";

type Row = { market: { id: string; event_id: string }; side: { side_index: number } };
const legsOf = async (page: Page, n: number) => {
  const all = (await (await page.request.get("/api/markets?limit=60&sort=edge")).json()).rows as Row[];
  return all.filter((r, i) => all.findIndex((x) => x.market.event_id === r.market.event_id) === i).slice(0, n).map((r) => `${r.market.id}:${r.side.side_index}`).join(",");
};
test.use({ viewport: { width: 440, height: 956 } });

for (const n of [2, 3]) {
  test(`${n} bets: the footer follows the answer closely, and does not move when it arrives`, async ({ page }) => {
    let answer = () => {};
    await page.route("**/api/check/combo", async (r) => { await new Promise<void>((ok) => { answer = ok; }); await r.continue(); });
    await page.goto(`/check/combo?legs=${await legsOf(page, n)}`);
    await expect(page.getByTestId("combo-leg")).toHaveCount(n);
    await expect(page.getByText("Working out your parlay…").first()).toBeVisible();
    const footer = () => page.locator("footer").evaluate((f) => f.getBoundingClientRect().top + scrollY);
    const before = await footer();
    await expect.poll(() => { answer(); return page.getByTestId("combo-chance").count(); }).toBe(1);
    const after = await footer();
    if (n === 2) expect(Math.abs(after - before)).toBeLessThanOrEqual(1);   // three bets may add "Weakest bet", far below the screen
    const end = await page.getByTestId("combo-legs").evaluate((ul) => ul.nextElementSibling!.getBoundingClientRect().bottom + scrollY);
    expect(after - end).toBeLessThan(80);
  });
}
