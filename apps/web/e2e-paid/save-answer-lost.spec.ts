// Dec 24: the connection drops after a bet reached us but before our answer got back. The page sends it again; it must be there once.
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

test("a bet whose answer got lost is sent again and saved once", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpPro(page, `answer-lost-${Date.now()}@example.com`);
  await page.goto("/bets");
  await page.waitForLoadState("networkidle");
  let n = 0;
  await page.route("**/api/data/journal", async (r) => {
    if (r.request().method() === "POST" && ++n === 1) return void (await r.fetch());   // it arrives and is saved; the page never hears back
    await r.continue();
  });
  await page.locator('input[type="file"]').setInputFiles({ name: "b.csv", mimeType: "text/csv", buffer: Buffer.from("market_id,side_index,question,price,shares,placed_at\nlost-a,0,Bet A,0.5,20,2026-11-16T03:30:00.000Z\n") });
  await expect(page.getByText(/^Imported 1 bet/)).toBeVisible({ timeout: 15_000 });
  expect(n).toBe(2);
  const all = await (await page.request.get("/api/data")).json() as { journal: { market_id: string }[] };
  expect(all.journal.map((j) => j.market_id)).toEqual(["lost-a"]);
});
