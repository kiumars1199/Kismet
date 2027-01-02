// Jan 2: the state page promised "Bets then show whether you can place them there (on Kalshi bets, under 'Why this bet?')", and after
// the pick every Kalshi bet said "Check Kalshi for <state>". The page now says which bets get an answer.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the state page says what a pick will and will not tell you, and fits a small phone", async ({ page }) => {
  await page.goto("/state");
  const picker = page.getByTestId("state-picker");
  await expect(picker).toContainText("Polymarket bets then show whether you can place them there.");
  await expect(picker).toContainText("Kalshi doesn't publish a list of states, so its bets say to check with Kalshi.");
  await expect(picker).not.toContainText("on Kalshi bets, under");

  await page.getByTestId("state-select").selectOption("TX");
  await expect(page.getByTestId("state-saved")).toHaveText("Saved", { timeout: 15_000 });

  await page.setViewportSize({ width: 320, height: 568 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
