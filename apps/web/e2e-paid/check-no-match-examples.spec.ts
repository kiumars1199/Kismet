// Check a bet, a search that matches nothing (Dec 27). The card said "Try a team or a topic", and the one-tap examples ("Try: NBA NFL
// Hockey") had gone with the first search: a dead end on a phone. The examples are offered again under the message.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("nothing matched: the examples are under the message, and one tap finds bets", async ({ page }) => {
  await page.goto("/check");
  await expect(page.getByTestId("check-examples").getByRole("button").first()).toBeVisible({ timeout: 30_000 });
  await expect(async () => {
    await page.locator("#check-q").fill("zzqqxx");
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.getByTestId("check-problem")).toHaveText("No open bets match those words. Try a team or a topic.", { timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
  const again = page.getByTestId("check-examples-again");
  const chips = again.getByRole("button");
  await expect(chips.first()).toBeVisible();
  expect(await chips.count()).toBeGreaterThanOrEqual(1);
  const [chip, card] = [(await chips.first().boundingBox())!, (await page.getByTestId("check-problem").boundingBox())!];
  expect(chip.y).toBeGreaterThanOrEqual(card.y + card.height);   // under the message
  expect(chip.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);

  const word = (await chips.first().innerText()).trim();
  await chips.first().click();
  await expect(page.locator("#check-q")).toHaveValue(word);
  await expect(page.getByTestId("check-problem")).toHaveCount(0, { timeout: 15_000 });
  await expect(again).toHaveCount(0);
});
