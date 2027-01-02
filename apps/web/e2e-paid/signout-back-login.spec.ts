// Dec 26: Back after signing out asks the server for the page just left (Account). It opened "Create your free account" for someone who
// had just signed out of theirs. It opens Log in now, saying they were signed out, and logging in returns them to that page.
import { expect, test } from "./fixtures";

const PASSWORD = "a long password 1";

test("Back after signing out opens Log in, not Sign up; a new visitor still gets Sign up", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `signout-back-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  const email = `signout-back-${Date.now()}@example.com`;

  await page.goto("/account");   // a new visitor: nothing to log in to
  await expect(page).toHaveURL(/\/signup\?next=%2Faccount$/);

  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(PASSWORD);
    if (!(await page.getByRole("checkbox").isChecked())) await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click({ timeout: 2_000 });
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url);
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });
  const skip = page.getByRole("button", { name: "Skip setup" });
  await expect(skip).toBeEnabled({ timeout: 30_000 });
  await skip.click();
  await expect(page).toHaveURL(/\/account$/, { timeout: 60_000 });   // where they were going when they signed up

  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "Log in" })).toBeVisible({ timeout: 30_000 });

  await page.goBack();
  await expect(page).toHaveURL(/\/login\?next=%2Faccount&ended=1$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Log in");
  await expect(page.getByTestId("login-ended")).toHaveText("You were signed out. Log in to pick up where you left off.");

  await expect(async () => {   // and logging in returns them to the page they went back to
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(PASSWORD);
    await page.getByRole("button", { name: "Log in", exact: true }).click({ timeout: 2_000 });
    await expect(page).toHaveURL(/\/account$/, { timeout: 8_000 });
  }).toPass({ timeout: 60_000 });
  expect((await page.context().cookies()).some((c) => c.name === "me_ended"), "forgotten once someone signs in").toBe(false);
});
