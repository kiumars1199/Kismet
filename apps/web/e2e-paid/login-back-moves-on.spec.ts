// Back after logging in (Dec 26): the browser shows the copy of Log in it kept, without asking the server, so a signed-in person was
// looking at the Log in form again, inside the signed-in app. The page now sends them on, as the server does for a page loaded afresh.
import { expect, test, type Page } from "./fixtures";

const PASSWORD = "a long password 1";
async function account(page: Page, email: string) {
  await page.goto("/signup");
  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(PASSWORD);
    if (!(await page.getByRole("checkbox").isChecked())) await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click({ timeout: 2_000 });
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url);
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });
  const skip = page.getByRole("button", { name: "Skip setup" });
  await expect(skip).toBeEnabled({ timeout: 30_000 });
  await skip.click();
  await expect(page).toHaveURL((u) => u.pathname === "/", { timeout: 60_000 });
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "Log in" })).toBeVisible({ timeout: 30_000 });
}
const today = (page: Page) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Today" });

test("Back after logging in does not show the Log in form to someone signed in", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `back-login-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  const email = `back-login-${Date.now()}@example.com`;
  await account(page, email);

  await page.goto("/about");   // where they were before Log in
  await page.goto("/login");
  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(PASSWORD);
    await page.getByRole("button", { name: "Log in", exact: true }).click({ timeout: 2_000 });
    await expect(page).toHaveURL((u) => u.pathname !== "/login", { timeout: 8_000 });
  }).toPass({ timeout: 60_000 });
  await expect(today(page)).toBeVisible({ timeout: 30_000 });

  await page.goBack();   // to the kept copy of Log in
  await expect(page).toHaveURL((u) => u.pathname !== "/login", { timeout: 20_000 });   // sent on
  await expect(today(page)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toHaveCount(0);

  // and Log in is not a stop on the way back any more: one more Back is the page before it
  await page.goBack();
  await expect(page).toHaveURL(/\/about$/, { timeout: 20_000 });
});

test("a kept copy of Sign up, once signed in, moves on too; signed out, both pages stay put", async ({ page, context }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await context.setExtraHTTPHeaders({ "x-e2e-device": `back-signup-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  // signed out: the forms stay
  for (const p of ["/login", "/signup"]) {
    await page.goto(p);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(800);
    await expect(page).toHaveURL(new RegExp(`${p}$`));
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  }
  // the copy the browser keeps is the signed-out page: served here as it was, to a browser that has signed in since
  const kept = await (await context.request.get("/signup", { headers: { cookie: "" } })).text();
  const email = `back-signup-${Date.now()}@example.com`;
  await account(page, email);
  await page.goto("/login");
  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(PASSWORD);
    await page.getByRole("button", { name: "Log in", exact: true }).click({ timeout: 2_000 });
    await expect(page).toHaveURL((u) => u.pathname !== "/login", { timeout: 8_000 });
  }).toPass({ timeout: 60_000 });
  await page.route("**/signup", (r) => (r.request().resourceType() === "document" ? r.fulfill({ status: 200, contentType: "text/html", body: kept }) : r.continue()), { times: 1 });
  await page.goto("/signup").catch(() => undefined);   // it moves on by itself
  await expect(page).toHaveURL((u) => u.pathname === "/", { timeout: 20_000 });
  await expect(today(page)).toBeVisible({ timeout: 30_000 });
});
