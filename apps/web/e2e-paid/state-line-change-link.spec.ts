// A signed-out visitor who had picked a state could not change it (Dec 28): the line under "Why this bet?" turned from a link
// ("Check your state") into plain text ("Check Kalshi for Nevada"), and nothing else on the site leads to the picker.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("homepage, signed out: with a state chosen the line keeps a Change link, which opens the picker and comes back", async ({ page }) => {
  await page.goto("/state?next=%2F");
  await page.getByTestId("state-select").selectOption("NV");
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await page.getByText("Why this bet?").first().click();
  const line = page.getByTestId("venue-availability").first();
  await expect(line).toContainText("Nevada", { timeout: 30_000 });
  const change = line.getByTestId("state-link");
  await expect(change).toHaveText("Change");
  await expect(change).toHaveAttribute("href", /^\/state\?next=%2F/);
  expect((await change.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  await change.click();
  await expect(page).toHaveURL(/\/state\?next=/, { timeout: 30_000 });
  await page.getByTestId("state-select").selectOption("");   // Not set
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await page.getByText("Why this bet?").first().click();
  // no state again: the whole line is the link, as before
  await expect(page.getByTestId("venue-availability").first().getByTestId("state-link")).toContainText("your state", { timeout: 30_000 });
});
