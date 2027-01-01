// Sign-in (independent read, Jan 1): a refusal is written at the top of the form, above the screen of a phone whose keyboard is up and
// whose page has scrolled to the password box; and the "confirm your email" card never said how long its link lasts.
import { expect, test } from "./fixtures";

test("a short screen scrolled to the password box: 'Wrong email or password.' is brought into view", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 420 });   // a phone with its keyboard up
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toBeEnabled({ timeout: 30_000 });
  await page.getByLabel("Email", { exact: true }).fill(`nobody-${Date.now()}@example.com`);
  const pw = page.locator("input").and(page.getByLabel("Password", { exact: true }));
  await pw.fill("not the password 1");
  await page.getByRole("button", { name: "Log in", exact: true }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 400));
  expect(await page.evaluate(() => scrollY), "the top of the form is off the screen").toBeGreaterThan(100);
  await pw.press("Enter");
  const said = page.getByRole("alert").filter({ hasText: /Wrong email or password|password/i }).first();
  await expect(said).toBeVisible({ timeout: 30_000 });
  await expect(said).toBeInViewport({ ratio: 1 });
});

test("440 px: the 'confirm your email' card says the link works once and for how long", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(`said-${Date.now()}@example.com`);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("main")).toContainText("you're signed in there. It works once and expires in 15 minutes.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});
