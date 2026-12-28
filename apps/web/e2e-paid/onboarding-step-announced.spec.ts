// Onboarding's Next swapped the whole step while focus stayed on the button at the bottom and nothing was announced (Dec 28,
// accessibility review): with a screen reader the new step was silent. Focus now moves to the step's heading, named with its number.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("Next and Back put focus on the new step's heading, which names the step; the first Tab is the step's own control", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `onbsay-${Date.now()}@example.com`;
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
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toHaveText("What do you bet on?");
  await expect(page.getByRole("button", { name: "Skip setup" })).toBeEnabled({ timeout: 30_000 });
  await expect(h1, "the first step opens without taking focus").not.toBeFocused();

  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(h1).toHaveText("How do you bet?");
  await expect(h1).toBeFocused();
  await expect(h1).toHaveAccessibleDescription("Step 2 of 3");
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await h1.evaluate((el) => getComputedStyle(el).outlineStyle), "no ring around a heading nobody tabbed to").toBe("none");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /Safer/ })).toBeFocused();

  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(h1).toHaveText("How Kismet works");
  await expect(h1).toBeFocused();
  await expect(h1).toHaveAccessibleDescription("Step 3 of 3");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(h1).toHaveText("How do you bet?");
  await expect(h1).toBeFocused();
});
