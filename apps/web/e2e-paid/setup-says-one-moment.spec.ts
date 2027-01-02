// Jan 2, slow phone: setup is on screen about three seconds before its code is running. Every control is dimmed and takes no tap in that
// time, and the page said nothing about it. Now "One moment…" shows beside the button, only if the wait lasts.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const inbox = async (page: Page, email: string) =>
  ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string | null }).url;

test("setup with its code held back says 'One moment…' after a moment, and stops saying it when the code is there", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `setup-wait-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  await page.goto((await inbox(page, email))!);
  await expect(page).toHaveURL(/\/onboarding/);
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("setup-wait")).toHaveCount(0);            // the code is here: no such line at all

  let release: () => void = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route("**/_next/static/chunks/**", async (route) => { await held; await route.continue(); });
  await page.goto("/onboarding", { waitUntil: "commit" });
  const line = page.getByTestId("setup-wait");
  await line.waitFor({ state: "attached" });
  const bar = page.getByTestId("onboarding-bar");
  await expect(bar).toBeVisible();   // in the page, but not laid out until its styles are in: measured before that it has no size (Jan 2, CI)
  const before = await bar.boundingBox();
  expect(await line.evaluate((el) => getComputedStyle(el).visibility)).toBe("hidden");   // not at once: a fast phone never sees it
  await expect(line).toBeVisible({ timeout: 5_000 });
  await expect(line).toHaveText("One moment…");
  expect((await bar.boundingBox())!.height).toBe(before!.height);          // and nothing moved when it came
  release();
  await expect(line).toHaveCount(0, { timeout: 45_000 });
  await expect(page.getByRole("button", { name: "Next" })).toBeEnabled();
});
