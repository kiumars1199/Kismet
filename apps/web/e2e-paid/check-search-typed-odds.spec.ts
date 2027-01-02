// Check a bet, odds typed after the name (Dec 27). "lakers 60", "spurs +150" and "lakers 0.61" answered "No open bets match those words":
// each number was read as a word the bet's title must hold. They find the team's bet, as "lakers" does.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

for (const [typed, title] of [
  ["lakers 60", "Lakers at Celtics: Boston to win"], ["spurs +150", "Clippers at Spurs: San Antonio to win"],
  ["lakers 0.61", "Lakers at Celtics: Boston to win"], ["celtics -110", "Lakers at Celtics: Boston to win"],
  // a stake, a payout and the site's name beside the team
  ["lakers $10", "Lakers at Celtics: Boston to win"], ["lakers 2x", "Lakers at Celtics: Boston to win"], ["kalshi lakers", "Lakers at Celtics: Boston to win"],
] as const) {
  test(`"${typed}" finds the bet`, async ({ page }) => {
    await page.goto("/check");
    const box = page.locator("#check-q");
    await expect(async () => {
      await box.fill(typed);
      await page.getByRole("button", { name: "Check", exact: true }).click();
      await expect(page.getByRole("button", { name: new RegExp(title) }).or(page.getByRole("link", { name: new RegExp(title) })).first()).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 45_000 });
    await expect(page.getByText("No open bets match those words")).toHaveCount(0);
  });
}

test("words that match nothing still say so", async ({ page }) => {
  await page.goto("/check");
  await expect(async () => {
    await page.locator("#check-q").fill("zzqqxx 60");
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.getByText("No open bets match those words")).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
});
