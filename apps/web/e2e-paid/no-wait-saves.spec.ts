// Dec 23: Edit bet stayed on screen until the server answered, and deleting a dashboard said "Dashboard not found" meanwhile.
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


/** Changes to `path` wait for `go()`, then go through or fail. */
async function hold(page: Page, path: string, method: string, fail = false) {
  let go = () => {};
  const gate = new Promise<void>((r) => { go = r; });
  await page.route(path, async (r) => { if (r.request().method() !== method) return r.continue(); await gate; return fail ? r.abort() : r.continue(); });
  return go;
}

test("Edit bet closes on the tap, and a failed save brings back what was typed; deleting a dashboard goes straight to the list", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpPro(page, `no-wait-${Date.now()}@example.com`);
  await page.goto("/bets");
  await page.waitForLoadState("networkidle");
  await page.locator('input[type="file"]').setInputFiles({ name: "b.csv", mimeType: "text/csv", buffer: Buffer.from("market_id,side_index,question,price,shares,placed_at\nnw-a,0,Bet A,0.5,20,2026-11-16T03:30:00.000Z\n") });
  await expect(page.getByText("Imported 1 bet")).toBeVisible();
  const back = page.getByLabel("What you get back if it wins, in dollars");
  const save = page.getByRole("button", { name: "Save", exact: true });
  await page.getByRole("button", { name: /^Mark result: / }).first().click();
  await back.fill("16");

  let go = await hold(page, "**/api/data/journal/*", "PATCH", true);
  await save.click();
  await expect(back).toBeHidden();   // the server hasn't answered yet
  await expect(page.getByTestId("my-bet")).toContainText("63% chance");
  go();
  await expect(page.getByTestId("save-failed")).toBeVisible();
  await expect(back).toHaveValue("16");
  await page.unroute("**/api/data/journal/*");
  await save.click();
  await expect.poll(async () => (await bets(page))[0]?.price).toBeCloseTo(0.625, 6);
  await expect(back).toBeHidden();

  await page.goto("/dashboards");
  await page.getByRole("button", { name: "Create my first dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboards\/.+/);
  // Dec 24: a new dashboard's first two panels asked for the model's picks (none today) and came up empty; they list Today's Kalshi bets
  await expect(page.getByText("Highest chance")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("main").locator('a[href^="/m/kalshi"]').first()).toContainText(/% chance · pays \d+\.\d\dx/, { timeout: 30_000 });
  go = await hold(page, "**/api/data/dashboards/*", "DELETE");
  await page.evaluate(() => { new MutationObserver(() => { if (document.body.textContent?.includes("Dashboard not found")) (window as { sawNotFound?: boolean }).sawNotFound = true; }).observe(document.body, { childList: true, subtree: true }); });
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No dashboards yet" })).toBeVisible();
  expect(await page.evaluate(() => (window as { sawNotFound?: boolean }).sawNotFound)).toBeUndefined();
  go();
  await expect.poll(async () => ((await (await page.request.get("/api/data")).json()) as { dashboards: unknown[] }).dashboards.length).toBe(0);
});
