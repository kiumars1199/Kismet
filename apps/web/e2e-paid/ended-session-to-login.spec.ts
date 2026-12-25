// A browser whose session has ended still sends its old sign-in cookie on the next visit. That person has an account: the wall sent them
// to "Create your free account" (Dec 25). They land on Log in now, with the page they wanted kept. A new visitor still gets Sign up.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("an ended session opens Log in for the page it wanted; a new visitor still gets Sign up", async ({ page, browser }) => {
  const email = `ended-${Date.now()}@example.com`;
  await page.goto("/login?next=/account");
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
    await expect(page).toHaveURL(/\/account$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });

  // the session ends elsewhere (signed out everywhere, a 4th device, a new password): the cookie is still here, and no longer good
  const session = (await page.context().cookies()).find((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name));
  expect(session, "the sign-in session cookie").toBeTruthy();
  const ended = { access_token: "ended", refresh_token: "ended", token_type: "bearer", expires_in: 3600, expires_at: 1, user: null };
  await page.context().addCookies([{ ...session!, value: `base64-${Buffer.from(JSON.stringify(ended)).toString("base64")}` }]);

  await page.goto("/account");
  await expect(page).toHaveURL(/\/login\?next=%2Faccount&ended=1$/);
  await expect(page.getByRole("heading", { level: 1, name: "Log in" })).toBeVisible();
  // and the page says why they are looking at a login form
  await expect(page.getByTestId("login-ended")).toHaveText("You were signed out. Log in to pick up where you left off.");
  // a small phone with Google on: the line must not push the Log in button behind the bottom bar
  await page.setViewportSize({ width: 375, height: 667 });
  const button = (await page.getByRole("button", { name: "Log in", exact: true }).boundingBox())!;
  const bar = await page.locator("nav").filter({ hasText: "Pricing" }).last().boundingBox();
  expect(button.y + button.height, "Log in button clears the bottom bar").toBeLessThanOrEqual(bar ? bar.y : 667);
  await page.setViewportSize({ width: 440, height: 956 });
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toBeVisible();

  // someone who never signed in here: Sign up, as before
  const fresh = await browser.newContext({ viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `fresh-${Date.now()}` } });
  const visitor = await fresh.newPage();
  await visitor.goto("/account");
  await expect(visitor).toHaveURL(/\/signup\?next=%2Faccount$/);
  await fresh.close();
});
