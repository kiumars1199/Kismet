// An address the form lets through and the server turns down ("sam..lee@gmail.com"): the answer blamed the tick box (ticked) or the
// password (fine). It names the address now (Jan 1).
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const WRONG = "That email address doesn't look right. Check it and try again.";

test("sign-up with a password, and the emailed link: both say it is the email address", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByRole("button", { name: "Create account" })).toBeEnabled({ timeout: 30_000 });
  await page.getByLabel("Email", { exact: true }).fill("sam..lee@gmail.com");
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert").filter({ hasText: WRONG })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("main")).not.toContainText("Enter a valid email and password");

  await page.getByRole("tab", { name: "Email link" }).click();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("alert").filter({ hasText: WRONG })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("main")).not.toContainText("tick the box");
  await expect(page.getByRole("checkbox")).toBeChecked();
});
