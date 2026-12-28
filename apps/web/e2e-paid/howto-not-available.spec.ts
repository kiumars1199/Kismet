// "How to bet this" on a Check a bet result, with a state where the site is not available (Dec 28). The sign-up steps and the bright
// "Open on Polymarket" button stood right under "Polymarket: not available in Nevada", and with a state set there was no link left
// to change it. Now: no steps and no button for a place the person can't bet, and the state can be changed from here.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("Nevada: Polymarket says not available, shows no steps and no Open button, and offers to change the state", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `howto-nv-${Date.now()}` });
  await page.goto("/state?next=%2Fcheck%3Fm%3D6417673%26side%3D1");
  await page.getByTestId("state-select").selectOption("NV");
  await expect(page).toHaveURL(/\/check\?m=6417673&side=1$/, { timeout: 30_000 });
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "How to bet this" }).click();
  const guide = page.getByTestId("howto");
  await guide.getByTestId("howto-venue-polymarket_us").or(guide.getByRole("button", { name: /Polymarket/ })).first().click();
  const said = guide.getByTestId("howto-restricted");
  await expect(said).toContainText("not available in Nevada.");
  await expect(said).toContainText("So there are no steps to show for it.");
  await expect(guide.getByTestId("howto-steps")).toHaveCount(0);
  await expect(guide.getByTestId("howto-link")).toHaveCount(0);
  await expect(guide.getByRole("link", { name: /Open on/ })).toHaveCount(0);
  // the way to change the state, and it comes back to this bet
  const change = said.getByTestId("state-link");
  await expect(change).toHaveAttribute("href", /^\/state\?next=%2Fcheck/);
  expect((await change.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await change.click();
  await expect(page).toHaveURL(/\/state\?next=/);
  await page.getByTestId("state-select").selectOption("");   // Not set
  await expect(page).toHaveURL(/\/check\?m=6417673&side=1$/, { timeout: 30_000 });
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });   // the same bet and side again: free
  await page.getByRole("button", { name: "How to bet this" }).click();
  await page.getByTestId("howto").getByRole("button", { name: /Polymarket/ }).first().click();
  await expect(page.getByTestId("howto").getByTestId("howto-steps").locator("li")).toHaveCount(3);
  await expect(page.getByTestId("howto").getByTestId("howto-restricted")).toHaveCount(0);
});
