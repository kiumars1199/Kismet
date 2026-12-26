// Dec 26: with the database down, My bets said "Loading your bets…" for about two minutes before it said it could not load them. Each
// "who am I?" took 14 s to fail (the database client had already asked four times, and we asked again on top), and the page tried six
// times. Now a try fails in 7 s and the page stops trying after 20 s: the notice is up in about half a minute, and "Try again" works.
import { expect, test } from "./fixtures";

test("the database goes down after sign-in: My bets says so within 45 s, and loads when it is back", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 440, height: 956 });
  const email = `dbdown-${Date.now()}@example.com`;
  await page.goto("/signup");
  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input[type=password]").fill("walk password 1");
    for (const box of await page.getByRole("checkbox").all()) if (!(await box.isChecked())) await box.check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).not.toHaveURL(/\/(onboarding|signup|login)/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });

  await page.request.get(`/e2e-mock/supabase/_dbdown?email=${encodeURIComponent(email)}`);
  await page.goto("/bets");
  const began = Date.now();
  const notice = page.getByTestId("store-failed");
  await expect(notice).toBeVisible({ timeout: 45_000 });   // was about 110 s
  await expect(notice).toContainText("We couldn't load your bets");
  await expect(notice).toContainText("Nothing is lost");
  await expect(page.getByText("Loading your bets…")).toHaveCount(0);
  expect(Date.now() - began).toBeGreaterThan(5_000);   // it did try again before giving up
  await expect(page).toHaveURL(/\/bets$/);   // never sent to Log in: they are signed in, it is us

  // the database is back: "Try again" loads the page
  await page.request.get(`/e2e-mock/supabase/_dbdown?up&email=${encodeURIComponent(email)}`);
  await notice.getByRole("button", { name: "Try again" }).click();
  await expect(notice).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByText("Loading your bets…")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "My bets", level: 1 })).toBeVisible();
});
