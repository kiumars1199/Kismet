// UI v2 Account and Invite, signed in (docs/design/ui-v2/Account, Invite): the identity row, the invite card with its live n of 5,
// the settings rows (Admin only for admins), the 1-800-GAMBLER line; /invite has a centered QR, the link with Copy and Share invite.
// UI_SHOTS=<dir> also saves screenshots at 390, 820 and 1440.
import { expect, test, type Page } from "./fixtures";

async function signIn(page: Page, email: string) {
  await page.goto("/login?next=/account");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: /Email me a sign-(in|up) link/ })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  for (const box of await page.getByRole("checkbox").all()) if (!(await box.isChecked())) await box.check();
  await page.getByRole("button", { name: /Email me a sign-(in|up) link/ }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/account$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

const shots = async (page: Page, name: string) => {
  const dir = process.env.UI_SHOTS;
  if (!dir) return;
  for (const [w, h] of [[390, 844], [820, 1180], [1440, 900]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${dir}/${name}-signed-in-${w}.png`, fullPage: true });
  }
};

test("account rows and invite, signed in (a member, then an admin)", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `ui6-${Date.now()}@example.com`);
  await expect(page.getByTestId("account-invite")).toContainText("0 of 5 joined", { timeout: 60_000 });
  for (const id of ["row-sports", "row-alerts", "row-results", "row-limits", "row-help"]) await expect(page.getByTestId(id)).toBeVisible();
  await expect(page.getByTestId("row-results")).toHaveAttribute("href", "/results");
  await expect(page.getByTestId("row-admin")).toHaveCount(0);   // admins only
  // M7: the old Plan, Sign-in and MCP cards are gone: the plan sits in the identity row, sign-out is one plain group, the connector is one closed row
  await expect(page.getByTestId("plan-name")).toHaveText("Free");
  await expect(page.getByRole("heading", { name: "Plan", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Sign-in", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  await expect(page.getByTestId("mcp-details")).toBeVisible();
  expect(await page.getByTestId("mcp-details").evaluate((d) => (d as HTMLDetailsElement).open)).toBe(false);
  await expect(page.getByRole("heading", { name: "Use Kismet in Claude" })).toBeHidden();
  await expect(page.getByTestId("account-disclaimer")).toHaveText("Market analytics, not financial advice. Based on past results. 18+. Gambling problem? Call 1-800-GAMBLER.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shots(page, "account");

  await page.goto("/invite");
  await expect(page.getByTestId("invite-counter")).toContainText("0 of 5");
  await expect(page.getByTestId("invite-qr").locator("svg")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Copy" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Share invite" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shots(page, "invite");

  const guest = await browser.newPage();
  await guest.goto("/invite");
  await expect(guest.getByTestId("invite-signed-out").getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login?next=/invite");
  await expect(guest.getByTestId("invite-sign-up")).toHaveAttribute("href", "/signup?next=/invite");   // someone with no account yet
  await guest.close();

  const admin = await browser.newPage();
  await admin.setViewportSize({ width: 390, height: 844 });
  await signIn(admin, "admin-e2e@example.com");   // playwright.paid.config.ts ADMIN_EMAILS
  await expect(admin.getByTestId("row-admin")).toHaveAttribute("href", "/admin/share");
  await admin.close();
});
