// Dec 31: with Safari's text at 150% (a page 293 px wide) "2.93x" stuck out of its card.
import { expect, test } from "@playwright/test";
import type { MarketsResponse } from "../lib/api";

for (const width of [293, 320, 390]) {
  test(`a bet's chance and payout stay inside their card at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    const { rows } = (await (await page.request.get("/api/markets?limit=100&sort=edge")).json()) as MarketsResponse;
    const longest = [...rows].sort((a, b) => a.side.ask! - b.side.ask!)[0]!;
    for (const r of [rows[0]!, longest]) {
      await page.goto(`/m/${r.market.id}?side=${r.side.side_index}`);
      const card = page.getByTestId("ice-hero"), pays = page.getByTestId("hero-pays");
      await expect(pays).toBeVisible();
      const inner = await pays.evaluate((el) => { const g = document.createRange(); g.selectNodeContents(el); const b = g.getBoundingClientRect(); return [b.left, b.right]; });
      const box = (await card.boundingBox())!;
      expect(inner[1]).toBeLessThanOrEqual(box.x + box.width - 12);
      expect(inner[0]).toBeGreaterThanOrEqual(box.x + 12);
    }
  });
}
