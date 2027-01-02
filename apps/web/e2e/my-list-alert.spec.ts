// Dec 25: an alert deleted or switched off on Alerts still said "Alert on" in My list, and nothing here turned it back on.
import { expect, test } from "@playwright/test";

test("My list shows the alert as it really is", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/watchlist");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => {
    const at = Date.now();
    localStorage.setItem("me:v1:watchlist", JSON.stringify([{ id: "w1", user_id: "local", created_at: new Date(at).toISOString(), updated_at: new Date(at).toISOString(), market_id: "gone-1", side_index: 0, note: null, target_price: null,
      snapshot: { question: "Rain in Oslo", outcome: "Yes", ask: 0.6, roi_pct: 1, closes_at: at / 1000 + 9e5, saved_side: 0 } }]));
  });
  await page.reload();
  const box = page.getByLabel("Alert me at");
  await expect(box).toBeVisible();
  const type = async (v: string) => { await box.fill(v); await box.press("Enter"); };
  await type("55");
  await expect(page.getByText("Alert on", { exact: true })).toBeVisible();
  await type("7.5");   // was kept as 75
  await expect(box).toHaveValue("7.5");
  await type("55");

  await page.goto("/alerts");
  await page.getByRole("switch", { name: /Rain in Oslo.* enabled/ }).click();
  await page.goto("/watchlist");
  await expect(page.getByText("Alert off")).toBeVisible();
  await expect(box).toHaveValue("55");
  await page.getByRole("button", { name: "Turn on the alert" }).click();
  await expect(page.getByText("Alert on", { exact: true })).toBeVisible();

  await page.goto("/alerts");
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("listitem").filter({ hasText: "Rain in Oslo" }).getByRole("button", { name: /Delete/ }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Rain in Oslo" })).toHaveCount(0);
  await page.goto("/watchlist");
  await expect(box).toHaveValue("");
  await expect(page.getByText(/^Alert o/)).toHaveCount(0);
});
