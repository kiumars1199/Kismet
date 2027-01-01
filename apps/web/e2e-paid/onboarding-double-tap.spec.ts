// Setup (independent read, Jan 1): a fast double tap on Next jumped over a step, or finished setup without "How Kismet works" ever
// showing; and "Skip setup" saved and opened the list while the main button still read "Next".
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

async function newAccount(page: Page) {
  const email = `dbl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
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
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeEnabled({ timeout: 30_000 });
}

/** Two taps 90 ms apart on the same spot, as a thumb does. */
async function doubleTap(page: Page) {
  const b = (await page.getByRole("button", { name: /^(Next|Show my list)$/ }).boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.click(x, y);
  await page.waitForTimeout(90);
  await page.mouse.click(x, y);
}

test("a double tap on Next opens the next step only", async ({ page }) => {
  test.setTimeout(180_000);
  await newAccount(page);
  await doubleTap(page);
  await page.waitForTimeout(600);
  await expect(page.getByRole("heading", { name: "How do you bet?" })).toBeVisible();
  await doubleTap(page);
  await page.waitForTimeout(1_500);
  await expect(page).toHaveURL(/\/onboarding/);
  await expect(page.getByRole("heading", { name: "How Kismet works" })).toBeVisible();
  // and the button works again once the step is there: it opens the list
  const last = page.getByRole("button", { name: "Show my list" });
  await expect(last).toBeEnabled();
  expect(await last.evaluate((el) => getComputedStyle(el).opacity), "not dimmed while it only waits out a double tap").toBe("1");
  await last.click();
  await page.waitForURL((u) => u.pathname === "/", { timeout: 60_000 });
});

test("Skip setup says the list is opening", async ({ page }) => {
  test.setTimeout(180_000);
  await newAccount(page);
  // the save takes a moment
  await page.route(/\/rest\/v1\/profiles/, async (route) => { if (route.request().method() !== "GET") await new Promise((r) => setTimeout(r, 2_500)); await route.continue(); });
  await page.getByRole("button", { name: "Skip setup" }).click();
  await expect(page.getByRole("button", { name: "Opening your list…" })).toBeVisible({ timeout: 2_000 });
  await page.waitForURL((u) => u.pathname === "/", { timeout: 60_000 });
});
