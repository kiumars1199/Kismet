// Onboarding's "Other $" box (Dec 27): "7.50" typed became $750, because the point was dropped and the digits kept, and $750 is then
// what "Add to My bets" starts from. Now the amount is taken as typed, and that is what Settings shows afterwards.
import { expect, test, type Page } from "./fixtures";

async function signUp(page: Page, email: string) {
  await page.goto("/signup");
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
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });
}
const next = (page: Page) => page.getByRole("button", { name: "Next", exact: true });

test("7.50 typed in Other $ is $7.50, not $750", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUp(page, `ob-stake-${Date.now()}@example.com`);
  await expect(next(page)).toBeEnabled({ timeout: 30_000 });
  await page.locator("button[aria-pressed]").first().click();
  await next(page).click();
  await expect(page.getByText("Step 2 of 3")).toBeVisible({ timeout: 15_000 });

  const box = page.getByLabel("Other stake in dollars");
  await expect(box).toHaveAttribute("inputmode", "decimal");   // the phone's number pad has the point
  await box.click();
  await page.keyboard.type("7.50", { delay: 40 });   // a key at a time, as on a phone
  await expect(box).toHaveValue("7.50");
  await next(page).click();
  await expect(page.getByText("Step 3 of 3")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Show my list" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible({ timeout: 60_000 });

  await page.goto("/settings");
  const saved = page.getByLabel("How much you usually bet, in dollars");
  await expect(saved).toHaveValue("7.5", { timeout: 30_000 });
});
