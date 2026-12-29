// Dec 23: Edit bet's Delete removed a logged bet for good on one tap, next to Cancel; and an Undo that failed looked as if it had worked.
import { expect, test, type Page } from "./fixtures";
import { expectPlanActive } from "./checkout";

async function signUp(page: Page, email: string) {
  await page.goto("/login?next=/pricing");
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
    await expect(page).toHaveURL(/\/pricing$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

async function signUpPro(page: Page, email: string) {
  await signUp(page, email);
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expectPlanActive(page);   // confirmed text, or the poll already reloaded /account
}

const bets = async (page: Page) => ((await (await page.request.get("/api/data")).json()) as { journal: { market_id: string; price: number; shares: number }[] }).journal;

test("Edit bet: a payout typed with a decimal is kept, Delete asks first, and a failed Undo says so", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpPro(page, `bet-edit-${Date.now()}@example.com`);
  await page.goto("/bets");
  await page.waitForLoadState("networkidle");
  await page.locator('input[type="file"]').setInputFiles({ name: "b.csv", mimeType: "text/csv", buffer: Buffer.from("market_id,side_index,question,price,shares,placed_at\nedit-a,0,Bet A,0.5,20,2026-11-16T03:30:00.000Z\n") });
  await expect(page.getByText("Imported 1 bet")).toBeVisible();
  const open = () => page.getByRole("button", { name: /^Mark result: / }).first().click();
  await open();
  const back = page.getByLabel("What you get back if it wins, in dollars");
  await back.fill("");
  await back.pressSequentially("12.5");
  await expect(back).toHaveValue("12.5");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await bets(page))[0]?.price).toBeCloseTo(0.8, 6);

  await open();
  page.once("dialog", (d) => { expect(d.message()).toContain("Delete this bet on"); void d.dismiss(); });
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(back).toBeVisible();   // still open, nothing gone
  expect(await bets(page)).toHaveLength(1);
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect.poll(async () => (await bets(page)).length).toBe(0);

  await page.goto("/?x0=1.1&x1=1.5&s=win_prob.desc&t=sports.nfl&ven=kalshi");
  await page.getByTestId("log-bet").first().click();
  await expect.poll(async () => (await bets(page)).length).toBe(1);
  await page.route("**/api/data/journal/*", (r) => r.abort());
  await page.getByRole("button", { name: "Undo" }).first().click();
  await expect(page.getByTestId("save-failed")).toBeVisible();
});
