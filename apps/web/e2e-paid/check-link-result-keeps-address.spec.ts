// Check a bet, a pasted link (Dec 27). The result had no address of its own: the page stayed at /check, so a refresh, or the phone reloading
// the tab after a look at the betting app, came back to an empty page and the link had to be found and pasted again. The result takes the
// address a result opened from search has. Opening it again is the same bet and side, which is free on every plan.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `link-address-${Date.now()}` } });

const POLY = "https://polymarket.com/event/nfl-ind-hou-2026-11-20";

test("signed out, on Free's one check: paste a link, check, refresh twice: the result is still there, and Back leaves in one step", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/about");
  await page.goto("/check");
  const box = page.locator("#check-q");
  await expect(async () => { await box.fill(POLY); await page.getByRole("button", { name: "Check", exact: true }).click(); await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 8_000 }); }).toPass({ timeout: 60_000 });
  await expect(page).toHaveURL(/\/check\?m=[^&]+&side=[01]$/);
  await expect(box).toHaveValue(POLY);   // what they pasted stays in the box
  const pays = await page.getByTestId("chk-mult").innerText();
  const title = await page.getByRole("heading", { level: 2 }).first().innerText();

  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(page.getByTestId("chk-mult")).toHaveText(pays, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText(title);
    await expect(page.getByText("you've used it")).toHaveCount(0);
  }
  await page.goBack();   // the address was replaced, not added: one Back leaves Check a bet
  await expect(page).toHaveURL(/\/about$/);
});
