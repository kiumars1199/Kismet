// "How to bet this" with two sites and no state chosen (Jan 1, first-time visitor review): both choices read "Check … for your state"
// and nothing said how to decide. A line under the choice leads to the state picker; once a state is set the line goes, since each
// site then says available or not.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("no state: a way to pick one sits under the two sites; with a state it is gone", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `howto-which-${Date.now()}` });
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "How to bet this" }).click();
  const guide = page.getByTestId("howto");
  expect(await guide.getByRole("group", { name: "Venue" }).getByRole("button").count()).toBeGreaterThan(1);
  const which = guide.getByTestId("howto-which");
  await expect(which).toHaveText("Not sure which? Pick your state and each one says if you can bet there.");
  const pick = which.getByTestId("state-link");
  expect((await pick.boundingBox())!.height, "a full-size tap target").toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await pick.click();
  await expect(page).toHaveURL(/\/state\?next=/, { timeout: 30_000 });
  await page.getByTestId("state-select").selectOption("NV");
  await expect(page).toHaveURL(/\/check\?m=6417673&side=1$/, { timeout: 30_000 });
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "How to bet this" }).click();
  await expect(page.getByTestId("howto").getByTestId("howto-avail").first()).toContainText("Nevada");
  await expect(page.getByTestId("howto").getByTestId("howto-which")).toHaveCount(0);
});
