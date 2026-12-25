// Logging in with a password stopped on "Tick this box to continue." every time, though the account accepted the 18+ and Terms box when
// it was made (Dec 25). It no longer asks again. An account that never accepted is still stopped by the server and asked for the tick.
import { expect, test, type Page } from "./fixtures";

const PASSWORD = "a long password 1";
const signUp = async (page: Page, email: string) => {
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  return ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string }).url;
};
const logIn = async (page: Page, email: string) => {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
};

test("an account that accepted at sign-up logs in with its password and no tick", async ({ page, browser }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const email = `no-tick-${Date.now()}@example.com`;
  await page.goto(await signUp(page, email));
  await expect(page).toHaveURL(/\/onboarding/);   // signed in: the tick from sign-up is now stored with the account

  const phone = await browser.newContext({ viewport: { width: 440, height: 956 } });   // another browser: no cookie of any kind
  const other = await phone.newPage();
  await other.goto("/login");
  await expect(other.getByRole("checkbox")).not.toBeChecked();
  await logIn(other, email);
  await expect(other).toHaveURL(/\/onboarding|\/(\?.*)?$/, { timeout: 20_000 });
  await expect(other.getByText("Tick this box to continue.")).toHaveCount(0);
  await expect(other.getByRole("link", { name: "Log in" })).toHaveCount(0);   // signed in
  await phone.close();
});

test("an account that never accepted is sent back and must tick; Google and the email link always ask", async ({ page, browser }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const email = `never-ticked-${Date.now()}@example.com`;
  const link = await signUp(page, email);

  // the confirmation link opened in another browser: the email is confirmed, nobody is signed in, nothing is stored as accepted
  const phone = await browser.newContext({ viewport: { width: 440, height: 956 } });
  const other = await phone.newPage();
  await other.goto(link);
  await expect(other).toHaveURL(/\/login\?error=link/);

  await other.goto("/login");
  await logIn(other, email);
  await expect(other).toHaveURL(/\/login\?error=terms/, { timeout: 20_000 });
  await expect(other.getByRole("alert").filter({ hasText: "Tick the box to confirm" })).toBeVisible();
  await logIn(other, email);   // again without the tick: stopped on the page now
  await expect(other.getByText("Tick this box to continue.")).toBeVisible();
  await expect(other).toHaveURL(/\/login\?error=terms/);
  await other.getByRole("checkbox").check();
  await other.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(other).toHaveURL(/\/onboarding/, { timeout: 20_000 });
  await phone.close();

  // what can make a new account keeps the tick: the email link, and Google
  const fresh = await browser.newContext({ viewport: { width: 440, height: 956 } });
  const p = await fresh.newPage();
  await p.goto("/login");
  await p.getByRole("button", { name: "Continue with Google" }).click();
  await expect(p.getByText("Tick this box to continue.")).toBeVisible();
  await expect(p).toHaveURL(/\/login$/);
  await p.goto("/login");
  await p.getByRole("tab", { name: "Email link" }).click();
  await p.getByLabel("Email", { exact: true }).fill(`link-${Date.now()}@example.com`);
  await p.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(p.getByText("Tick this box to continue.")).toBeVisible();
  await expect(p.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
  await fresh.close();
});
