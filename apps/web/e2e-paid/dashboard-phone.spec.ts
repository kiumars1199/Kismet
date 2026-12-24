// Dec 24: a dashboard on a phone: boxes in plain words, thumb-sized move and remove buttons, and they do what they say.
import { expect, test, type Page } from "./fixtures";
import { expectPlanActive } from "./checkout";

async function signUp(page: Page, email: string) {
  await page.goto("/login?next=/pricing");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/pricing$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

async function signUpPro(page: Page, email: string) {
  await signUp(page, email);
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expectPlanActive(page);   // confirmed text, or the poll already reloaded /account
}

test("a phone dashboard: add, move and remove a box", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpPro(page, `dash-phone-${Date.now()}@example.com`);
  await page.goto("/dashboards");
  await page.getByRole("button", { name: "Create my first dashboard" }).click();
  const titles = page.locator("main section h2");
  await expect(titles.first()).toHaveText("Most likely right now, in numbers", { timeout: 30_000 });

  await page.getByRole("button", { name: "Add a box" }).click();
  await page.getByLabel("What it shows").selectOption({ label: "My list" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(titles).toHaveCount(4);
  await expect(titles.last()).toHaveText("My list");

  await page.getByRole("button", { name: "Edit layout" }).click();
  for (const name of ["Move earlier", "Move later", "Remove this box"]) {
    const b = (await page.getByRole("button", { name }).last().boundingBox())!;
    expect(Math.min(b.width, b.height), name).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole("button", { name: "Move earlier" }).last().click();
  await expect(titles.nth(2)).toHaveText("My list");
  await page.getByRole("button", { name: "Remove this box" }).nth(2).click();
  await expect(titles).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
