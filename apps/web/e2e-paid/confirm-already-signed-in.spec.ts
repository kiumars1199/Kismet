// A sign-in link opened again by someone already signed in (Dec 28): from the email a second time, or the browser's history. The page
// asked them to "Finish signing in" and tick the 18+ box again, and its button landed on a page with nothing to say. Now it says who
// is signed in, and the main button goes on.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

const PASSWORD = "a long password 1";
const emailed = async (page: Page, email: string) =>
  ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}&as=template`)).json()) as { url: string | null }).url!;

test("the emailed link, opened again while signed in: says so, and Continue goes on", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `again-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const link = await emailed(page, email);

  // first time, signed out: the page as it was
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Finish signing in" })).toBeVisible();
  await expect(page.getByTestId("confirm-already")).toHaveCount(0);
  await expect(page.getByTestId("confirm-sign-in")).toHaveText("Sign in");
  if (await page.getByRole("checkbox", { name: /18 or older/ }).count()) await page.getByRole("checkbox", { name: /18 or older/ }).check();
  await page.getByTestId("confirm-sign-in").click();
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 30_000 });

  // the same link again
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "You're signed in" })).toBeVisible();
  await expect(page.getByTestId("confirm-already")).toContainText(`You're already signed in as ${email}.`);
  const go = page.getByTestId("confirm-continue");
  expect((await go.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await expect(page.getByTestId("confirm-sign-in")).toHaveText("Sign in with this link instead");   // still possible: it may be another account's link
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  await go.click();
  await expect(page).not.toHaveURL(/\/auth\/confirm/, { timeout: 30_000 });
  expect(((await (await page.request.get("/api/me")).json()) as { user?: { email?: string } }).user?.email).toBe(email);
});
