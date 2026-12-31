// Dec 30: "Add to parlay" on a Kalshi bet's page opened the checker with that one bet, also for someone with the parlay builder: the parlay they were building
// was somewhere else. It adds to that parlay now, as on a Polymarket bet's page.
import { expect, test } from "@playwright/test";

test("a Kalshi bet's page adds to the parlay being built, once a game", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const { meta } = await (await page.request.get("/api/meta")).json();
  await page.clock.setFixedTime(new Date((meta.scanned_at + 60) * 1000));
  await page.goto(`/m/${encodeURIComponent("kalshi:KXNFLGAME-26DEC00-X")}?side=0`);
  const card = page.getByTestId("kalshi-detail"), title = (await card.getByRole("heading", { level: 1 }).innerText()).trim();
  const add = card.getByRole("button", { name: "Add to parlay" });
  await add.click();
  await expect(card.getByRole("button", { name: "In parlay ✓" })).toHaveAttribute("aria-pressed", "true");
  expect((await card.getByRole("button", { name: "In parlay ✓" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.goto("/combos");
  await expect(page.getByTestId("parlay-leg")).toHaveCount(1);
  await expect(page.getByTestId("parlay-leg")).toContainText(title);
});
