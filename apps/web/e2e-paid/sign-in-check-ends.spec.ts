// Dec 26: every request asks the account service who is there, and nothing limited the wait. When it took the question and never answered,
// a signed-in person's page never came: a blank tab, loading for as long as the host allowed. The check is now given 5 s, and for the
// next 10 s that visitor's checks fail at once (lib/auth/fetch-ends.ts): the page says what it says for "no answer", Log in under
// "Sign-in isn't available right now", after about 10 s. The stand-in service never answers "who is this?" for "+hangs" accounts.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the account service takes the question and never answers: the page comes within 25 s and says so", async ({ page, context }) => {
  test.setTimeout(240_000);
  await page.setExtraHTTPHeaders({ "x-e2e-device": `hangs-${Date.now()}` });
  const email = `hangs-${Date.now()}+hangs@example.com`;
  await page.goto("/signup?next=/account");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input[type=password]").fill("walk password 1");
  await page.getByRole("checkbox").check();
  await expect(async () => {
    await page.getByRole("button", { name: "Create account", exact: true }).click({ timeout: 3_000 });
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  const began = Date.now();
  await page.goto(url, { timeout: 90_000 });   // signs in; from here on "who is this?" is never answered

  await expect(page).toHaveURL(/\/login\?next=.*error=unavailable/, { timeout: 60_000 });
  await expect(page.getByRole("alert").filter({ hasText: "Sign-in isn't available right now. Try again in a minute." })).toBeVisible();
  const took = Date.now() - began;
  expect(took).toBeGreaterThan(4_000);    // it did wait for an answer
  expect(took).toBeLessThan(25_000);      // and it ended (it never did; measured: 10 s)
  await expect(page.getByText("You were signed out")).toHaveCount(0);
  const names = (await context.cookies()).map((c) => c.name);
  expect(names).not.toContain("me_ended");
  expect(names.some((n) => /^sb-.+-auth-token/.test(n))).toBe(true);   // still signed in, for when the service answers again

  // a page that needs no account still opens while the service hangs
  const t = Date.now();
  await page.goto("/about", { timeout: 90_000 });
  await expect(page.getByRole("heading", { name: "How it works", level: 1 })).toBeVisible();
  expect(Date.now() - t).toBeLessThan(15_000);
});
