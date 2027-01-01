// The Menu (independent read, Jan 1): it never showed which page is open, and with the site banner above the header it opened on top
// of its own button.
import { expect, test } from "./fixtures";

test("440 px, signed in: the Menu marks the page that is open, and opens under its button when the header sits lower", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const email = `menu-here-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("menu password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);

  // a page under Results: Results is the one marked, and it looks different from the rows around it
  await page.goto("/results/all");
  const button = page.getByRole("button", { name: "Menu" });
  await expect(async () => { await button.click(); await expect(page.getByTestId("account-menu")).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 30_000 });
  const menu = page.getByTestId("account-menu");
  const current = menu.locator('a[aria-current="page"]');
  await expect(current).toHaveCount(1);
  await expect(current).toContainText("Results");
  const colour = (l: import("@playwright/test").Locator) => l.evaluate((el) => getComputedStyle(el).color);
  expect(await colour(current)).not.toBe(await colour(menu.getByRole("link", { name: /Settings/ })));
  // with nothing above the header it opens where it always did
  expect(Math.round((await menu.boundingBox())!.y)).toBe(68);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  // the site banner, two lines tall, stands above the header (the setting is the owner's: stood in for here)
  await page.evaluate(() => { const b = document.createElement("div"); b.style.cssText = "height:64px"; b.textContent = "banner"; document.body.prepend(b); });
  await button.click();
  await expect(menu).toBeVisible();
  const b = (await button.boundingBox())!, m = (await menu.boundingBox())!;
  expect(m.y, "the panel starts under the button").toBeGreaterThanOrEqual(b.y + b.height);
  expect(m.y + m.height, "and still fits the screen").toBeLessThanOrEqual(956);
  await button.click();   // the button is not covered: it closes the menu
  await expect(menu).toBeHidden();
});
