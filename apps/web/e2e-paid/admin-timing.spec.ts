// Marc, Dec 10 ("I press a filter and it takes 20-30 sec"): an admin sees how long the last list request took and where the time went
// (lib/data/timing.ts, components/screener/AdminTiming.tsx). A normal user's responses carry no timing, so they see nothing.
import { expect, test, type Page } from "./fixtures";

async function signIn(page: Page, email: string) {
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
  }).toPass({ timeout: 60_000 });
}

const tapRange = async (page: Page) => {
  await page.goto("/");
  const tab = page.getByRole("tab", { name: /^1\.5–3x/ });
  await expect(tab).toBeVisible({ timeout: 30_000 });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 30_000 });
};

test("an admin sees where a filter's time went; a normal user sees nothing", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await signIn(page, "timing-admin-e2e@example.com");   // playwright.paid.config.ts ADMIN_EMAILS; not admin-e2e, whose first sign-in admin.spec.ts expects
  await tapRange(page);
  // the page's own load (a refresh): the browser's first byte and the server's steps
  await expect(page.getByTestId("admin-page-timing")).toContainText(/^Admin · page load: first byte [\d.]+ s · server [\d.]+ s: sign-in [\d.]+ s/, { timeout: 30_000 });
  await expect(page.getByTestId("admin-timing")).toContainText(/^Admin · last list [\d.]+ s · server [\d.]+ s/, { timeout: 30_000 });
  await expect(page.getByTestId("admin-timing")).toContainText(/(fresh|warm) server \(up \d+ s, request \d+/);

  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-e2e-device": `timing-${Date.now()}` } });
  const user = await ctx.newPage();
  await signIn(user, `timing-user-${Date.now()}@example.com`);
  const res = user.waitForResponse((r) => new URL(r.url()).pathname === "/api/flags");
  await tapRange(user);
  expect((await res).headers()["server-timing"]).toBeUndefined();
  await expect(user.getByTestId("admin-timing")).toHaveCount(0);
  await expect(user.getByTestId("admin-page-timing")).toHaveCount(0);
  expect(await user.content()).not.toContain("kalshi-on;dur");   // the page's steps never reach a normal user's HTML
  await ctx.close();
});
