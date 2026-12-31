// UI v2 Search (docs/design/ui-v2 Search): best bets that match first ("Best bets · N", the ranked rows, every range), then the
// other open markets that match with their price and no chance; Cancel clears the search. No best bet: never a dead end.
import { expect, test } from "@playwright/test";
import { row } from "./ice";

for (const [w, h] of [[390, 844], [820, 1180], [1440, 900]] as const) {
  test(`a search on Best bets at ${w}px: best bets first, then other markets; Cancel clears it`, async ({ page, request }) => {
    await page.setViewportSize({ width: w, height: h });
    // a word from a best bet's question that also matches other markets
    const { rows } = await (await request.get("/api/flags?ps=200&g=0")).json();
    const word: string = rows[0].market.question.split(/\W+/).filter((x: string) => x.length > 4)[0];
    const flags = await (await request.get(`/api/flags?q=${encodeURIComponent(word)}&ps=50`)).json();   // grouped, as the page: one row per game
    await page.goto(`/?q=${encodeURIComponent(word)}`);
    await expect(page.getByTestId("search-input")).toHaveValue(word);   // the Search mockup's box, with Cancel
    await expect(page.getByTestId("search-best-h")).toHaveText(`Open bets · ${flags.total_groups ?? flags.total}`);
    await expect(row(page).first()).toBeVisible();
    await expect(page.getByRole("tablist", { name: "Payout range" })).toHaveCount(0);   // a search spans every range
    const other = page.getByTestId("other-markets");
    if (await other.count()) {
      await expect(other.getByRole("heading")).toHaveText("Other bets · price only");
      const ids = await row(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-market-id")));
      // no best bet at all among the others: not the rows shown, nor one folded into "+N more" or on a later page (review #193)
      const best = new Set(((await (await request.get(`/api/flags?q=${encodeURIComponent(word)}&ps=200&g=0`)).json()).rows as { market: { id: string } }[]).map((r) => r.market.id));
      for (const id of await other.getByTestId("other-market").evaluateAll((els) => els.map((e) => e.getAttribute("data-market-id")))) {
        expect(ids).not.toContain(id);
        expect(best.has(id!), `${id} is a best bet`).toBe(false);
      }
      await expect(other.getByTestId("other-market").first()).toContainText(/price (\d+%|<1%|>99%)$/);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByTestId("search-cancel").click();
    await expect(page).not.toHaveURL(/q=/);
    await expect(page.getByRole("tablist", { name: "Payout range" })).toBeVisible();
  });
}

test("a search with no best bet: says so, with Alert me and Check a bet", async ({ page }) => {
  await page.goto("/?q=zzqx-no-such-team");
  const box = page.getByTestId("search-no-best");
  await expect(box).toContainText("Nothing matches “zzqx-no-such-team” right now: no open bet and no open market.");
  await expect(box).not.toContainText("below");   // nothing is listed below, so the copy doesn't point there
  await expect(page.getByTestId("other-market")).toHaveCount(0);
  await expect(box.getByRole("link", { name: "Alert me" })).toHaveAttribute("href", "/alerts");
  await expect(box.getByRole("link", { name: "Check a bet" })).toHaveAttribute("href", /^\/check/);
  await expect(page.getByTestId("search-best-h")).toHaveText("Open bets · 0");
});

// Dec 29: it said "no open bet and no open market" about bets that were open and only filtered out
test("a search the filters leave empty: says it is the filters, and one tap shows the bets", async ({ page }) => {
  await page.goto("/?q=first&x0=400&x1=401");
  const box = page.getByTestId("search-no-best");
  await expect(box).toContainText("No bet matches “first” with the filters you have on.");
  await expect(box).not.toContainText("no open bet");
  await box.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/x0=/);
  await expect(page).toHaveURL(/q=first/);
  await expect(page.getByTestId("search-clear-filters")).toHaveCount(0);
});
