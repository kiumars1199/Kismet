// Jan 2: the address typed on Sign up was gone after "Already have an account? Log in" (and the other way round): typed twice, on a phone.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the typed address follows a tap between Sign up and Log in; a fresh visit starts empty", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `follow-${Date.now()}@example.com`;
  await page.goto("/signup");
  await expect(page.getByRole("button", { name: "Create account" })).toBeEnabled({ timeout: 60_000 });
  const box = page.getByLabel("Email", { exact: true });
  await box.fill(email);
  await page.getByRole("main").getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { level: 1, name: "Log in" })).toBeVisible();
  await expect(box).toHaveValue(email);
  await expect(page.locator('input[type="password"]')).toHaveValue("");

  // and back again, changed on the way
  await box.fill(`b-${email}`);
  await page.getByRole("main").getByRole("link", { name: "Create a free account" }).click();
  await expect(page).toHaveURL(/\/signup/);
  await expect(box).toHaveValue(`b-${email}`);
  await expect(page.getByRole("checkbox")).not.toBeChecked();   // the 18+ box is theirs to tick each time

  // a fresh load of the page: empty, as before
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1, name: "Log in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Log in", exact: true }).last()).toBeEnabled({ timeout: 60_000 });
  await expect(box).toHaveValue("");
});
