// The first-run tour (Dec 28). The tabs show through its dimming, but the first tap on one only closed the tour: two taps to leave.
// After that tap the tour is dismissed, so it does not come back on the next visit.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

async function newAccountOnToday(page: Page) {
  const email = `tour-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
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
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).not.toHaveURL(/\/onboarding/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
  await expect(page.getByTestId("tour")).toBeVisible({ timeout: 30_000 });
}

test("not dismissed yet (a refresh): the tour is still there, as before", async ({ page }) => {
  test.setTimeout(180_000);
  await newAccountOnToday(page);
  await page.reload();
  await expect(page.getByTestId("tour")).toBeVisible({ timeout: 30_000 });
});

test("one tap on a tab while the tour is up closes it and goes to that tab", async ({ page }) => {
  test.setTimeout(180_000);
  await newAccountOnToday(page);
  const tab = page.locator('nav[aria-label="Main"].fixed').getByRole("link", { name: "My bets" });
  const box = (await tab.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);   // a real tap at that spot: the tour's shield is on top
  await expect(page).toHaveURL(/\/bets/, { timeout: 30_000 });
  await expect(page.getByTestId("tour")).toHaveCount(0);
  await page.goto("/");   // dismissed by that tap: Today opens without it
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1_500);
  await expect(page.getByTestId("tour")).toHaveCount(0);
});

test("a tap elsewhere outside the card only closes the tour", async ({ page }) => {
  test.setTimeout(180_000);
  await newAccountOnToday(page);
  await page.mouse.click(8, 150);
  await expect(page.getByTestId("tour")).toHaveCount(0);
  expect(new URL(page.url()).pathname, "still on Today").toBe("/");
});

test("the first card appears in its place: it does not fly in from the corner of the screen", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => {   // the card's left edge at every frame it can be seen in
    const seen: number[] = ((window as unknown as { __left: number[] }).__left = []);
    const look = () => { const c = document.querySelector<HTMLElement>('[data-testid="tour"] [role="dialog"]'); if (c && getComputedStyle(c).visibility === "visible") seen.push(Math.round(c.getBoundingClientRect().left)); requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  await newAccountOnToday(page);
  await expect(page.getByTestId("tour").getByRole("button", { name: "Next" })).toBeFocused();
  const left = await page.evaluate(() => (window as unknown as { __left: number[] }).__left);
  expect(left.length).toBeGreaterThan(0);
  expect(Math.min(...left)).toBeGreaterThanOrEqual(16);   // the margin the card always keeps
});
