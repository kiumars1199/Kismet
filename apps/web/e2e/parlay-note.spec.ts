// Dec 23: "2 bets left your parlay because they closed" sat over the bottom of the screen, on top of a bet page's Bet button.
import { expect, test } from "@playwright/test";

test("the note about closed parlay bets doesn't cover the Bet button", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const leg = (id: string, name: string) => ({ market_id: id, event_id: `e${id}`, side_index: 0, question: `${name} vs. Other`, outcome: name, event: `${name} vs. Other`, url: "https://polymarket.com", ask: 0.8, q: 0.85, q_low: 0.83, fee: 0.01, closes_at: 1_700_000_000 });
  await page.addInitScript((legs) => localStorage.setItem("me-combo-v1", JSON.stringify({ state: { legs }, version: 0 })), [leg("a", "Alpha"), leg("b", "Beta")]);
  const { meta } = await (await page.request.get("/api/meta")).json();
  await page.clock.setFixedTime(new Date((meta.scanned_at + 60) * 1000));
  await page.goto("/m/6417673");
  const note = page.getByTestId("combo-dropped"), bar = page.getByTestId("bet-bar");
  await expect(note).toContainText("2 bets left your parlay");
  await expect(bar).toBeInViewport();
  const n = (await note.boundingBox())!, b = (await bar.boundingBox())!, h = (await page.locator("header").first().boundingBox())!;
  expect(n.y + n.height).toBeLessThanOrEqual(b.y);
  expect(n.y).toBeGreaterThanOrEqual(h.y + h.height - 12);   // nor the header's buttons
  await page.screenshot({ path: "test-results/parlay-note.png" });
  await note.getByRole("button", { name: "OK" }).click();
  await expect(note).toHaveCount(0);
});
