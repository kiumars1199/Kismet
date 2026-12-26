// Signing out, in WebKit at iPhone sizes (Dec 26; see overhaul-iphone-journey.spec.ts). Back after signing out asks for the page just left:
// it must open Log in, not "Create your free account", also when the first thing this phone ever met was the sign-up wall for that page
// (a browser replays a kept redirect on Back). And after deleting an account, the same page opens Sign up: there is nothing to log in to.
// The file name puts it in the iphone-390 and iphone-430 projects.
import { expect, test, type Page } from "./fixtures";

const PASSWORD = "an iphone password 6";
/** No script error and never the error screens. WebKit logs every request that leaving a page cuts short, and Playwright reports those
 *  lines as page errors: a page being left, not a fault on it. */
function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => { const m = String(e).slice(0, 300); if (!/^(Error: )?Fetch API cannot load \S+ ?\S* due to access control checks/.test(m)) errors.push(m); });
  return async () => {
    expect(errors, "script errors on the way").toEqual([]);
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
  };
}
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "nothing wider than the screen").toBeLessThanOrEqual(0);
const newPhone = (page: Page, name: string) => page.context().setExtraHTTPHeaders({ "x-e2e-device": `${name}-${Date.now()}-${Math.random().toString(36).slice(2)}` });
/** A new visitor opens Account, meets the sign-up wall, signs up there and comes back to Account through the email link and setup. */
async function signUpFromAccount(page: Page, email: string) {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/signup\?next=%2Faccount$/);
  await expect(async () => {   // a tap before the scripts are ready does nothing, by design: fill and tap until it takes
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(PASSWORD);
    if (!(await page.getByRole("checkbox").isChecked())) await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).tap({ timeout: 2_000 });
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url);
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });
  const skip = page.getByRole("button", { name: "Skip setup" });
  await expect(skip).toBeEnabled({ timeout: 30_000 });
  await skip.tap();
  await expect(page).toHaveURL(/\/account$/, { timeout: 60_000 });
}

test("iPhone: Back after signing out opens Log in, and logging in returns to the page", async ({ page }) => {
  test.setTimeout(240_000);
  const clean = watch(page);
  await newPhone(page, "iphone-signout");
  const email = `iphone-signout-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  await signUpFromAccount(page, email);

  // The tap comes right after setup moved to Account without a page load. In WebKit that tap sometimes started a navigation that never
  // finished (3 of about 10 CI runs, always the first project, Dec 26). Not yet known whether the browser drops the form or the server
  // does not answer, so: what the sign-out request did is printed when the first tap does not take, and the next try loads Account afresh,
  // as overhaul-iphone-journey.spec.ts does before its own Sign out.
  const signOutLog: string[] = [];
  const t0 = Date.now();
  const note = (what: string) => signOutLog.push(`${Date.now() - t0}ms ${what}`);
  page.on("request", (r) => { if (r.isNavigationRequest()) note(`asked ${r.method()} ${new URL(r.url()).pathname}`); });
  page.on("requestfailed", (r) => { if (r.isNavigationRequest()) note(`failed ${r.method()} ${new URL(r.url()).pathname}: ${r.failure()?.errorText ?? "?"}`); });
  page.on("response", (r) => { if (r.request().isNavigationRequest()) note(`answered ${r.status()} ${new URL(r.url()).pathname}`); });
  let tries = 0;
  await expect(async () => {
    if (tries++) {
      console.log(`[iphone-signout] sign out did not take on try ${tries - 1}, at ${page.url()}: ${signOutLog.join(" | ") || "no navigation request seen"}`);
      await page.goto("/account");
    }
    note(`tap ${tries}`);
    if (/\/account$/.test(page.url())) await page.getByRole("button", { name: "Sign out", exact: true }).tap({ timeout: 5_000 });
    else await page.goto("/");   // the earlier tap had signed out after all, only slowly: Account sent us to Log in
    await expect(page.getByRole("banner").getByRole("link", { name: "Log in" })).toBeVisible({ timeout: 15_000 });
  }).toPass({ timeout: 90_000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/login\?next=%2Faccount&ended=1$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Log in");
  await expect(page.getByTestId("login-ended")).toHaveText("You were signed out. Log in to pick up where you left off.");
  await fits(page);

  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(PASSWORD);
    await page.getByRole("button", { name: "Log in", exact: true }).tap({ timeout: 2_000 });
    await expect(page).toHaveURL(/\/account$/, { timeout: 8_000 });
  }).toPass({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible({ timeout: 30_000 });
  await clean();
});

test("iPhone: after deleting an account, its pages open Sign up, never Log in", async ({ page }) => {
  test.setTimeout(240_000);
  const clean = watch(page);
  await newPhone(page, "iphone-delete");
  const email = `iphone-delete-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  await signUpFromAccount(page, email);

  await page.getByRole("button", { name: "Delete account…" }).tap();
  await page.getByLabel(`Type ${email} to confirm`).fill(email);
  await page.getByRole("button", { name: "Delete permanently" }).tap();
  await expect(page).toHaveURL(/\/\?deleted=1/, { timeout: 30_000 });
  await fits(page);
  for (const path of ["/account", "/bets"]) {   // twice: a late answer from before the deletion must not bring Log in back
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/signup\\?next=${encodeURIComponent(path)}$`));
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Create your free account");
  }
  await clean();
});
