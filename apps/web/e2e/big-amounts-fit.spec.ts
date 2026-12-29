// Dec 29: on a small phone a big loss was split over two lines after its minus sign, so it read as "$999,999.00"; and a long dashboard name ran off the page.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 320, height: 640 } });

test("a loss keeps its minus sign on the same line, and amounts have their commas", async ({ page }) => {
  await page.goto("/bets");
  await page.getByRole("button", { name: /add a bet/i }).first().click();
  const box = page.getByRole("dialog");
  await box.getByRole("button", { name: /parlay, or/i }).click();
  await box.getByLabel("What did you bet on?").fill("Lakers and Celtics to win");
  await box.getByLabel("How much you bet, in dollars").fill("999999");
  await box.getByLabel("What you get back if it wins, in dollars").fill("99999999");
  await expect(box).toContainText("your $999,999 included");
  await box.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: /^It lost/ }).click();
  const loss = page.getByTestId("bet-net");
  await expect(loss).toHaveText("−$999,999.00");
  expect(await loss.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size; })).toBe(1);
});

test("a dashboard's long name stays on the page", async ({ page }) => {
  await page.goto("/dashboards");
  await page.getByRole("button", { name: "Create my first dashboard" }).click();
  await page.getByRole("button", { name: "Rename" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Mysuperlongdashboardnamewithoutspaces");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toHaveText("Mysuperlongdashboardnamewithoutspaces");
  expect(await h1.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});
