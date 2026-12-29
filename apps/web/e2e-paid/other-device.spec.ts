// Dec 25: the account's lists loaded once per page. A phone left open on My list showed what the computer saved only after a reload.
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

/** The phone is put away and picked up again this many minutes later, the page still open. */
const away = (page: Page, minutes: number) => page.evaluate((ms) => {
  const real = Date.now.bind(Date), show = (v: string) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); };
  show("hidden");
  Date.now = () => real() + ms;
  show("visible");
  Date.now = real;
}, minutes * 60_000);

test("a page left open shows what was saved on another device, and an older note is not written over a newer one", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpPro(page, `other-device-${Date.now()}@example.com`);
  const origin = new URL(page.url()).origin;
  const bet = { market_id: "kalshi:KXNFLGAME-26DEC00-X", side_index: 0, note: "from the phone", target_price: null, snapshot: null };
  const first = (await (await page.request.post("/api/data/watchlist", { data: bet, headers: { origin } })).json()) as { id: string };
  await page.goto("/watchlist");
  const rows = page.locator("li[data-row]"), note = rows.first().getByPlaceholder("Why you saved it");
  await expect(note).toHaveValue("from the phone");

  // the computer: the same account in another browser
  const mac = await browser.newContext({ storageState: await page.context().storageState() });
  expect((await mac.request.patch(`${origin}/api/data/watchlist/${first.id}`, { data: { note: "from the computer" }, headers: { origin } })).ok()).toBe(true);
  expect((await mac.request.post(`${origin}/api/data/watchlist`, { data: { ...bet, market_id: "6417673", note: null }, headers: { origin } })).ok()).toBe(true);

  let asked = 0;
  page.on("request", (r) => { if (r.method() === "GET" && new URL(r.url()).pathname === "/api/data") asked++; });
  await away(page, 2);   // a moment away asks nothing
  await page.waitForTimeout(500);
  expect(asked).toBe(0);
  await expect(rows).toHaveCount(1);
  await away(page, 30);
  await expect(rows).toHaveCount(2);
  const mine = page.locator('li[data-row][data-market-id="kalshi:KXNFLGAME-26DEC00-X"]').getByPlaceholder("Why you saved it");
  await expect(mine).toHaveValue("from the computer");
  await mine.focus();
  await mine.blur();
  await page.waitForTimeout(500);
  const { watchlist } = (await (await page.request.get("/api/data")).json()) as { watchlist: { id: string; note: string | null }[] };
  expect(watchlist.find((r) => r.id === first.id)?.note).toBe("from the computer");
  await mac.close();
});

// Dec 29: the same in a second tab of one browser, where it took up to 10 minutes away too.
test("a bet saved in a second tab is in My list in the first, without a reload", async ({ page, context }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpPro(page, `second-tab-${Date.now()}@example.com`);
  const origin = new URL(page.url()).origin;
  const bet = { market_id: "kalshi:KXNFLGAME-26DEC00-X", side_index: 0, note: null, target_price: null, snapshot: null };
  expect((await page.request.post("/api/data/watchlist", { data: bet, headers: { origin } })).ok()).toBe(true);
  await page.goto("/watchlist");
  const rows = page.locator("li[data-row]");
  await expect(rows).toHaveCount(1);
  let loads = 0;
  page.on("load", () => loads++);

  const b = await context.newPage();
  await b.goto("/watchlist");
  await b.getByLabel("Search for a bet to save").fill("denmark");
  await b.getByRole("main").getByRole("button", { name: "Save", exact: true }).first().click();
  await expect(b.locator("li[data-row]")).toHaveCount(2);
  await expect(rows).toHaveCount(2);
  expect(loads).toBe(0);
});

test("upgraded on another device: the page left open on the phone unlocks when they come back to it", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUp(page, `other-device-plan-${Date.now()}@example.com`);
  await page.goto("/alerts");
  await expect(page.getByTestId("alerts-free-note")).toBeVisible();
  let loads = 0;
  page.on("load", () => loads++);
  await away(page, 30);   // nothing changed: the page stays
  await page.waitForTimeout(1_500);
  expect(loads).toBe(0);

  const mac = await browser.newContext({ storageState: await page.context().storageState() });
  const desk = await mac.newPage();
  await desk.goto("/pricing");
  await desk.getByTestId("checkout-pro").click();
  await expect(desk).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expectPlanActive(desk);
  await mac.close();

  await expect(page.getByTestId("alerts-free-note")).toBeVisible();
  await away(page, 30);
  await expect(page.getByTestId("alerts-free-note")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New alert" })).toBeVisible();
  expect(loads).toBe(1);
});

test("signed out in another tab: coming back shows the page for someone signed out", async ({ page }) => {
  test.setTimeout(240_000);
  await signUp(page, `other-device-out-${Date.now()}@example.com`);
  const who = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/me");
  await page.goto("/check");
  await (await who).finished();   // the page knows who this is
  await expect(page.locator("body")).toHaveAttribute("data-session", "in");
  await page.context().clearCookies();
  await away(page, 30);
  await expect(page.locator("body")).toHaveAttribute("data-session", "out");
});
