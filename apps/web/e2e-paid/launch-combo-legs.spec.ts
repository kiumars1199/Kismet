// Combo checker legs per plan (owner, Dec 1): Free up to 3, Pro up to 4, Premium no limit. More legs than the plan allows answers
// 403 { code: "leg_limit" } before anything is counted (Free keeps its one check), and the page shows why instead of the button.
import { expect, test, type Page } from "./fixtures";
import { expectPlanActive } from "./checkout";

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
  }).toPass({ timeout: 90_000 });
}

const ownDevice = (page: Page) => page.context().setExtraHTTPHeaders({ "x-e2e-device": `t-${Date.now()}-${Math.random().toString(36).slice(2)}` });
const marketIds = async (page: Page, n: number) => {
  const r = await page.request.get("/api/markets?limit=40");
  const ids = ((await r.json()).rows as { market: { id: string } }[]).map((x) => x.market.id);
  return [...new Set(ids)].slice(0, n);
};
const combo = (page: Page, ids: string[]) =>
  page.request.post("/api/check/combo", { data: { legs: ids.map((m) => ({ m, side: 0 })) }, headers: { Origin: new URL(page.url()).origin } });

test("Free: 4 legs is refused without spending the day's check, 3 legs scores; Pro: 4 legs scores, 5 is refused", async ({ page }) => {
  test.setTimeout(300_000);
  await ownDevice(page);
  await signIn(page, `legs-free-${Date.now()}@example.com`);
  const ids = await marketIds(page, 6);
  expect(ids.length).toBe(6);

  const four = await combo(page, ids.slice(0, 4));
  expect(four.status()).toBe(403);
  expect(await four.json()).toMatchObject({ code: "leg_limit", max: 3 });
  expect((await combo(page, ids.slice(0, 3))).status()).toBe(200);   // the refusal above did not use the one Free check

  // a 4-leg link on Free: the legs show, the page says why and offers plans, there is no "Check this combo" button
  await page.goto(`/check/combo?legs=${ids.slice(0, 4).map((m) => `${m}:0`).join(",")}`);
  await expect(page.getByTestId("combo-leg")).toHaveCount(4, { timeout: 30_000 });
  await expect(page.getByTestId("combo-leg-limit")).toContainText("This combo has 4 legs. Free checks combos of up to 3 legs.");
  await expect(page.getByTestId("combo-check-btn")).toHaveCount(0);
  await expect(page.getByTestId("combo-legs-allowed")).toContainText("2 to 3 legs on Free.");

  await page.goto("/pricing");
  await expect(page.getByRole("row", { name: /Legs per combo/ })).toContainText("Up to 3");
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expectPlanActive(page);
  expect((await combo(page, ids.slice(0, 4))).status()).toBe(200);
  const five = await combo(page, ids.slice(0, 5));
  expect(five.status()).toBe(403);
  expect(await five.json()).toMatchObject({ code: "leg_limit", max: 4 });
});

test("Premium: a 6-leg combo scores, and the page says there is no leg limit", async ({ page }) => {
  test.setTimeout(300_000);
  await ownDevice(page);
  await signIn(page, `legs-premium-${Date.now()}@example.com`);
  await page.goto("/pricing");
  await page.getByTestId("checkout-premium").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expectPlanActive(page);
  const ids = await marketIds(page, 6);
  expect((await combo(page, ids)).status()).toBe(200);
  await page.goto(`/check/combo?legs=${ids.map((m) => `${m}:0`).join(",")}`);
  await expect(page.getByTestId("combo-leg")).toHaveCount(6, { timeout: 30_000 });
  await expect(page.getByTestId("combo-legs-allowed")).toContainText("no limit on Premium");
  await expect(page.getByTestId("combo-leg-limit")).toHaveCount(0);
});
