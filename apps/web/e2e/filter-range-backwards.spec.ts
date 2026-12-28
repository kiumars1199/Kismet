// "Price from 60 to 20" gave 0 bets with no word on why (Dec 28). The filters now say which box is the wrong way round.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });

test("a price range or closing time the wrong way round is explained, and the line goes when it is put right", async ({ page }) => {
  await page.goto("/markets");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /^More filters/ }).click();
  const from = page.getByLabel("Price from"), to = page.getByLabel("to", { exact: true });
  await from.fill("60");
  await to.fill("20");
  await to.press("Enter");
  const price = page.getByText("“Price from” is higher than “to”, so no bet fits.");
  await expect(price).toBeVisible();
  await to.fill("80");
  await to.press("Enter");
  await expect(price).toHaveCount(0);

  await page.getByLabel("Within (custom)").fill("6");
  const after = page.getByRole("textbox", { name: "Closes after" });
  await after.fill("24");
  await after.press("Enter");
  const time = page.getByText("“Closes after” has to be fewer hours than “Within”, or no bet fits.");
  await expect(time).toBeVisible();
  await after.fill("2");
  await after.press("Enter");
  await expect(time).toHaveCount(0);
});
