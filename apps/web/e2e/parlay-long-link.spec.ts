// Parlay checker: a bet's link over 500 characters (tracking a share adds) said "Something went wrong. Try again in a moment.", and trying
// again never fixed it (Dec 25). The single-bet checker's half is test/check-long-link.test.ts.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });

test("a link with a long tail of tracking adds its bet; an address that is itself too long says so", async ({ page }) => {
  const m = ((await (await page.request.get("/api/markets/6417673")).json()) as { market: { url: string } }).market;
  const short = m.url.replace(/[?#].*$/, "");
  await page.goto("/check/combo");
  await expect(page.locator("[data-combo-pending]")).toHaveCount(0, { timeout: 20_000 });
  const input = page.getByLabel("Add a bet by link or words"), add = page.getByRole("button", { name: "Add", exact: true });
  await input.fill(`${short}?utm_source=share&fbclid=${"x".repeat(700)}`);
  await add.click();
  await expect(page.getByTestId("combo-leg")).toHaveCount(1);
  await expect(input).toHaveValue("");   // emptied, as after a short link

  await input.fill(`https://polymarket.com/event/${"x".repeat(3000)}`);
  await add.click();
  await expect(page.getByText("That link is too long to read. Open the bet on Kalshi or Polymarket and copy its link.")).toBeVisible();
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  await expect(page.getByTestId("combo-leg")).toHaveCount(1);
});
