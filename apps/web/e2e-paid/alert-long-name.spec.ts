// Dec 25: a target price on a saved bet with a long name could never be saved. Its alert is named "<bet>: price at 60% or lower", the server
// takes 80 characters, and the page answered "Couldn't save that. Check your connection and try again."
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

type Rule = { kind: string; name: string; threshold: number | null; cooldown_minutes: number };
const rules = async (page: Page) => (await (await page.request.get("/api/data")).json()).alert_rules as Rule[];

test("a target price saves on a bet with a long name, and a huge wait saves as a week", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpPro(page, `alert-long-name-${Date.now()}@example.com`);
  // "RCD Mallorca vs Barcelona: at least one team not to score in the 1st half"
  const saved = await page.request.post("/api/data/watchlist", { data: { market_id: "6674184", side_index: 1, note: null, target_price: null, snapshot: null }, headers: { origin: new URL(page.url()).origin } });
  expect(saved.ok()).toBe(true);
  const { meta } = await (await page.request.get("/api/meta")).json();
  await page.clock.setFixedTime(new Date((meta.scanned_at + 60) * 1000));   // the test data's own day: over by today's clock
  await page.goto("/watchlist");
  const row = page.locator('[data-row][data-market-id="6674184"]'), box = row.getByLabel(/^Alert me at/);
  await expect(row.getByRole("link", { name: /at least one team not to score/ })).toBeVisible();
  await box.fill("60");
  await box.press("Enter");
  await expect(row.getByText("Alert on")).toBeVisible();
  await expect(page.getByTestId("save-failed")).toHaveCount(0);
  const [made] = await rules(page);
  expect(made).toMatchObject({ kind: "market_price", threshold: 0.6 });
  expect(made!.name.length).toBeLessThanOrEqual(80);
  expect(made!.name).toBe("RCD Mall…: at least one team not to score in the 1st half: price at 60% or lower");   // the game gives way, never the side or the price

  await page.goto("/alerts");
  await page.getByRole("button", { name: "New alert" }).click();   // for a saved view: a price alert rests a day, so it has no such box
  const dialog = page.getByRole("dialog");
  await dialog.getByTestId("alert-more").locator("summary").click();
  await dialog.getByLabel("Cooldown in minutes").fill("99999");
  await dialog.getByRole("button", { name: "Create alert" }).click();
  await expect(dialog).toBeHidden();
  expect((await rules(page)).find((r) => r.kind === "preset_match")?.cooldown_minutes).toBe(10_080);
});
