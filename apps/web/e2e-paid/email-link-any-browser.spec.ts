// The emails Supabase sends for us (supabase/templates/) carried a link that only finished in the browser that asked for it. Sign up in
// Safari and tap the link inside the Gmail app, or sign up inside TikTok (the link then opens in Safari): "That link didn't work" (Dec 25).
// The templates now send the token to our own page. The mock keeps that email too: _inbox?email=…&as=template.
import { expect, test, type Browser, type Page } from "./fixtures";

const PASSWORD = "a long password 1";
const phone = (browser: Browser, device: string) => browser.newContext({ viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `${device}-${Date.now()}` } });
const emailed = async (page: Page, email: string) =>
  ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}&as=template`)).json()) as { url: string | null }).url!;

async function signUp(page: Page, email: string, path = "/signup") {
  await page.goto(path);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
}

test("a sign-up confirmed in a different browser is signed in there, after the 18+ tick", async ({ browser }) => {
  const first = await phone(browser, "first");
  const a = await first.newPage();
  const email = `any-${Date.now()}@example.com`;
  await signUp(a, email);
  const link = await emailed(a, email);
  expect(link).toContain("/auth/callback?token_hash=");
  expect(link).toContain("type=email");

  const other = await phone(browser, "other");   // the Gmail app's browser: nothing of the first one's
  const b = await other.newPage();
  await b.goto(link);
  await expect(b.getByRole("heading", { name: "Finish signing in" })).toBeVisible();
  // this browser never saw the sign-up form: the 18+ box is asked for here, and the button waits for it
  const tick = b.getByRole("checkbox", { name: /18 or older/ });
  await expect(tick).toBeVisible();
  // the page's one button is a full-width bar like Sign up's and Log in's, not a small button at the left edge (Dec 27)
  const [btn, box] = [(await b.getByTestId("confirm-sign-in").boundingBox())!, (await b.locator("label[for=confirm-accept]").boundingBox())!];
  expect(Math.abs(btn.width - box.width)).toBeLessThanOrEqual(1);
  expect(btn.height).toBeGreaterThanOrEqual(48);
  await b.getByTestId("confirm-sign-in").click();
  await expect(b).toHaveURL(/\/auth\/confirm/);   // the browser's own "tick this box": nothing sent, the link not used up
  await tick.check();
  await b.getByTestId("confirm-sign-in").click();
  await expect(b).toHaveURL(/\/onboarding/);   // a new account, signed in
  expect(((await (await b.request.get("/api/me")).json()) as { user?: { email?: string } }).user?.email).toBe(email);
  expect(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await first.close(); await other.close();
});

test("in the same browser there is no second tick, and the page asked for is where it ends", async ({ browser }) => {
  const ctx = await phone(browser, "same");
  const page = await ctx.newPage();
  const email = `same-${Date.now()}@example.com`;
  await signUp(page, email, "/signup?next=%2Fpricing");
  await page.goto(await emailed(page, email));
  await expect(page.getByRole("heading", { name: "Finish signing in" })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);   // ticked a moment ago, in this browser
  await page.getByTestId("confirm-sign-in").click();
  await expect(page).toHaveURL(/\/onboarding|\/pricing/);
  expect(((await (await page.request.get("/api/me")).json()) as { user?: { email?: string } }).user?.email).toBe(email);
  await ctx.close();
});

test("a link used once does not work a second time", async ({ browser }) => {
  const ctx = await phone(browser, "twice");
  const page = await ctx.newPage();
  const email = `twice-${Date.now()}@example.com`;
  await signUp(page, email);
  const link = await emailed(page, email);
  await page.goto(link);
  await page.getByTestId("confirm-sign-in").click();
  await expect(page).toHaveURL(/\/onboarding/);
  const other = await phone(browser, "twice-other");
  const b = await other.newPage();
  await b.goto(link);
  await b.getByRole("checkbox", { name: /18 or older/ }).check();
  await b.getByTestId("confirm-sign-in").click();
  await expect(b).toHaveURL(/\/login\?error=link/);
  await expect(b.getByRole("alert").first()).toContainText("That link didn't work");
  await ctx.close(); await other.close();
});

test("a password reset opened in a different browser reaches the new-password page", async ({ browser }) => {
  const first = await phone(browser, "reset");
  const a = await first.newPage();
  const email = `reset-any-${Date.now()}@example.com`;
  await signUp(a, email);
  await a.goto(await emailed(a, email));
  await a.getByTestId("confirm-sign-in").click();
  await expect(a).toHaveURL(/\/onboarding/);

  const asker = await phone(browser, "reset-asker");   // asks for the reset on one browser…
  const c = await asker.newPage();
  await c.goto("/login");
  await c.getByLabel("Email", { exact: true }).fill(email);
  await c.getByRole("button", { name: /Forgot/ }).click();
  await expect(c.getByRole("status").filter({ hasText: "reset link" }).first()).toBeVisible();
  const link = await emailed(c, email);
  expect(link).toContain("type=recovery");

  const other = await phone(browser, "reset-other");   // …and opens the email on another
  const b = await other.newPage();
  await b.goto(link);
  await expect(b.getByText("Tap the button to set a new password.")).toBeVisible();
  await b.getByRole("checkbox", { name: /18 or older/ }).check();
  await expect(b.getByRole("heading", { level: 1 })).toHaveText("Reset your password");   // not "Finish signing in": they asked for a reset
  await b.getByRole("button", { name: "Set a new password" }).click();
  await expect(b).toHaveURL(/\/reset-password/);
  await expect(b.locator('input[type="password"]').first()).toBeVisible();
  await first.close(); await asker.close(); await other.close();
});

test("a link with its token cut off says so and offers Log in", async ({ browser }) => {
  const ctx = await phone(browser, "cut");
  const page = await ctx.newPage();
  await page.goto("/auth/confirm?type=email");
  await expect(page.getByText("This link isn't complete.")).toBeVisible();
  await page.getByTestId("confirm-to-login").click();
  await expect(page).toHaveURL(/\/login$/);
  await ctx.close();
});
