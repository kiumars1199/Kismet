// Check a bet (Dec 24): the address of a Polymarket game page, polymarket.com/sports/<league>/<game>, is what the browser shows with a
// game open. Pasted here it was refused with "That Polymarket link doesn't go to a bet". It is read like the game's /event/ link now.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

const GAME = "nfl-ind-hou-2026-11-20";   // Colts vs. Texans in the fixture

async function check(page: import("@playwright/test").Page, text: string) {
  await page.goto("/check");
  await page.getByLabel("Bet link or words").fill(text);
  await page.getByRole("button", { name: "Check", exact: true }).click();
}

test("a game page's address is checked, the same bet as its /event/ link", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `pm-game-${Date.now()}` });
  await check(page, `https://polymarket.com/event/${GAME}`);
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 30_000 });
  const viaEvent = await page.getByTestId("check-verdict-card").innerText();

  for (const text of [`https://polymarket.com/sports/nfl/${GAME}`, `Colts vs. Texans https://polymarket.com/sports/nfl/${GAME}?tid=99`, `polymarket.com/sports/nfl-2026/games/week/11/${GAME}`]) {
    await check(page, text);
    await expect(page.getByTestId("chk-score"), text).toBeVisible({ timeout: 30_000 });
    expect(await page.getByTestId("check-verdict-card").innerText(), text).toBe(viaEvent);
    await expect(page.getByText("doesn't go to a bet")).toHaveCount(0);
  }
});

test("a list of games is still not a bet, and says so", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `pm-list-${Date.now()}` });
  await check(page, "https://polymarket.com/sports/nfl/games");
  await expect(page.getByText("That Polymarket link doesn't go to a bet. Open the bet on Polymarket and copy its link.")).toBeVisible();
  await expect(page.getByTestId("chk-score")).toHaveCount(0);
});
