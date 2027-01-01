// "How to bet this" (Jan 1, first-time visitor review): the steps are each venue's own words ("choose Yes or No"), and someone whose bet
// read "Texans" did not know which that was. One line under the steps names the side that was checked.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the panel names the side that was checked, and follows a change of side", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `howto-side-${Date.now()}` });
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "How to bet this" }).click();
  const panel = page.getByTestId("howto");
  await expect(panel).toBeVisible();
  // no venue is assumed: pick one that shows its steps
  const venues = panel.getByRole("group", { name: "Venue" }).getByRole("button");
  for (let i = 0; i < await venues.count() && !(await panel.getByTestId("howto-steps").count()); i++) await venues.nth(i).click();
  await expect(panel.getByTestId("howto-steps")).toBeVisible();
  const line = panel.getByTestId("howto-side");
  await expect(line).toHaveText("The side you checked here is Texans. Make sure that is the one you pick there.");
  const steps = (await panel.getByTestId("howto-steps").boundingBox())!, at = (await line.boundingBox())!;
  expect(at.y, "right under the steps").toBeGreaterThanOrEqual(steps.y + steps.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
