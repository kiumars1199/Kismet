// Dec 23: an import of bets that lost the connection halfway said nothing of what it had saved, and running it again logged those bets twice.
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

test("an import that stops halfway says how far it got; the same file again adds only the rest", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpPro(page, `import-twice-${Date.now()}@example.com`);
  await page.goto("/bets");
  await page.waitForLoadState("networkidle");
  const file = { name: "my-bets.csv", mimeType: "text/csv", buffer: Buffer.from("market_id,side_index,question,price,shares,placed_at\nimp-a,0,Bet A,0.5,20,2026-11-16T03:30:00.000Z\nimp-b,0,Bet B,0.4,10,2026-11-16T04:30:00.000Z\n") };
  const pick = page.locator('input[type="file"]');
  let n = 0;   // the connection goes at the second bet and stays gone: one failed save alone is sent again by itself (lib/ask.ts)
  await page.route("**/api/data/journal", (r) => (r.request().method() === "POST" && ++n >= 2 ? r.abort() : r.continue()));
  await pick.setInputFiles(file);
  await expect(page.getByText("Saved 1 of 2 bets, then it stopped.")).toBeVisible();
  await page.unroute("**/api/data/journal");
  await pick.setInputFiles(file);
  await expect(page.getByText("Imported 1 bet, 1 already here.")).toBeVisible();
  await page.reload();
  const all = await (await page.request.get("/api/data")).json() as { journal: { market_id: string }[] };
  expect(all.journal.map((j) => j.market_id).sort()).toEqual(["imp-a", "imp-b"]);
});
