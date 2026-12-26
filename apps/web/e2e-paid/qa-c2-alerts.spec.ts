// Marc's QA list, Nov 20 (lane C2): #23 /alerts never renders blank on first load; #23/#64 the page says plainly
// where alerts go, a Pro rule can turn email on (the server cron emails it), and /pricing no longer sells
// Telegram/Discord alerts. Supabase and Stripe are the in-app mock (app/e2e-mock).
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

test("#23/#64 Pro: /alerts renders before its scripts load, says where alerts go, and a new rule can email", async ({ page }) => {
  await signUpPro(page, `qa-c2-alerts-${Date.now()}@example.com`);

  // #23: what shows before any client chunk loads (chunks aborted; inline scripts still run). Server-rendered header
  // and a loading line, never an empty page. (Not reproduced blank in the mock before the change either; see the log.)
  await page.goto("/alerts");   // compile once on the dev server
  await page.route("**/_next/static/chunks/**", (r) => r.abort());
  await page.goto("/alerts");
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Alerts", exact: true })).toBeVisible();   // exact: the Phone alerts card (T-wt2g) is in the server HTML too
  // that card shows "Checking this device…" with no button until scripts run: no control that does nothing
  await expect(main.getByTestId("push-toggle")).toContainText("Checking this device");
  await expect(main.getByTestId("push-toggle").getByRole("button")).toHaveCount(0);
  await expect(main.getByText(/While Kismet is open, we check every 2 minutes/)).toBeVisible();
  await expect(main.getByText("Loading your alerts…")).toBeVisible();   // not "No alerts of your own yet" before data loads
  await page.unroute("**/_next/static/chunks/**");

  await page.goto("/alerts");
  await expect(page.getByText(/While Kismet is open, we check every 2 minutes/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("In the bell here, by email or on your phone.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "No alerts of your own yet" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("alerts-free-note")).toHaveCount(0);   // Nov 21: the upgrade note is Free only

  await page.getByRole("button", { name: "New alert" }).click();
  const dialog = page.getByRole("dialog");
  const emailSwitch = dialog.getByRole("switch", { name: "Email" });
  await expect(emailSwitch).toBeChecked();   // Pro: a new rule starts with email on
  await expect(dialog.getByText("Even when Kismet is closed", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Create alert" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/inbox \+ notification \+ email/)).toBeVisible();
  const { alert_rules } = await (await page.request.get("/api/data")).json();
  expect(alert_rules).toHaveLength(1);
  expect(alert_rules[0].channels).toEqual(["email", "push"]);

  // Dec 23: a switch only ever emailed, and a price set in My list only reached the bell
  await page.getByRole("switch", { name: "Closing soon" }).click();
  const channelsOf = async (kind: string) => ((await (await page.request.get("/api/data")).json()).alert_rules as { kind: string; channels: string[] }[]).filter((r) => r.kind === kind).map((r) => r.channels);
  await expect.poll(() => channelsOf("closing_soon")).toEqual([["email", "push"]]);
  const saved = await page.request.post("/api/data/watchlist", { data: { market_id: "kalshi:KXNFLGAME-26DEC00-X", side_index: 0, note: null, target_price: null, snapshot: null }, headers: { origin: new URL(page.url()).origin } });
  expect(saved.ok()).toBe(true);
  const { meta } = await (await page.request.get("/api/meta")).json();
  await page.clock.setFixedTime(new Date((meta.scanned_at + 60) * 1000));   // the test data's own day: by today's clock its game has started, and My list then offers no alert
  await page.goto("/watchlist");
  const target = page.getByLabel(/Alert me at/);
  await target.fill("40", { timeout: 30_000 });
  await target.blur();
  await expect(page.getByText("Alert on", { exact: true })).toBeVisible();
  await expect.poll(() => channelsOf("market_price")).toEqual([["email", "push"]]);
  await target.fill("35");   // a new price is saved on the same alert
  await target.blur();
  await expect.poll(async () => ((await (await page.request.get("/api/data")).json()).alert_rules as { kind: string; threshold: number }[]).filter((r) => r.kind === "market_price").map((r) => r.threshold)).toEqual([0.35]);
});

// Dec 23: Free's limit is 0 alerts, but the page said "alerts reach you only while Kismet is open" and let people fill in the whole form.
test("Free: /alerts says alerts come with Pro and offers none the server would refuse", async ({ page }) => {
  await signUp(page, `nov21-free-alerts-${Date.now()}@example.com`);
  await page.goto("/alerts");
  const note = page.getByTestId("alerts-free-note");
  await expect(note).toBeVisible({ timeout: 30_000 });
  await expect(note).toContainText("Alerts come with Pro.");
  await expect(note.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/pricing");
  await expect(page.getByRole("heading", { name: "No alerts of your own yet" })).toBeVisible();
  await expect(page.getByTestId("morning-email").getByRole("switch")).toBeVisible();   // Free too (Dec 25)
  await expect(page.getByRole("switch")).toHaveCount(1);   // and no other
  await expect(page.getByRole("button", { name: /New alert|Create an alert/ })).toHaveCount(0);
  const bet = page.waitForResponse(/KXNFLGAME-26DEC00-X/);
  await page.goto("/alerts?market=kalshi:KXNFLGAME-26DEC00-X&side=0");   // "Alert me" on a bet
  await (await bet).finished();   // the form opened right after this answer
  await expect(note).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Dashboards: the same, "Create my first dashboard" was offered and then refused
  await page.goto("/dashboards");
  await expect(page.getByRole("link", { name: /^Dashboards come with Pro/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /New dashboard|Create my first/ })).toHaveCount(0);

  // My list: the "Alert me at" box said "Alert on" for an alert the server had refused
  const saved = await page.request.post("/api/data/watchlist", { data: { market_id: "kalshi:KXNFLGAME-26DEC00-X", side_index: 0, note: null, target_price: null, snapshot: null }, headers: { origin: new URL(page.url()).origin } });
  expect(saved.ok()).toBe(true);
  const { meta } = await (await page.request.get("/api/meta")).json();
  await page.clock.setFixedTime(new Date((meta.scanned_at + 60) * 1000));   // the test data's own day: by today's clock its game has started, and My list then offers no alert
  await page.goto("/watchlist");
  await expect(page.getByRole("link", { name: "Price alerts come with Pro" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel(/Alert me at/)).toHaveCount(0);
});

test("#64 /pricing sells no Telegram or Discord alerts and says how alerts arrive", async ({ request }) => {
  const html = await (await request.get("/pricing")).text();
  expect(html).not.toMatch(/Telegram|Discord/);
  expect(html).toContain("Email + browser while Kismet is open, no limit");
  expect(html).toContain("Alerts by email, and in the browser while Kismet is open, no limit");
});

test("#38/#58/#72 /pricing states the AI connector allowance the same way on the table and the cards", async ({ request }) => {
  const html = await (await request.get("/pricing")).text();
  expect(html).toContain("Use Kismet in Claude, ChatGPT and Cursor: 3 calls a day");
  expect(html).toContain("Use Kismet in Claude, ChatGPT and Cursor: no daily cap (up to 60 calls a minute)");
  expect(html).toContain(">3 calls a day<");
  expect(html).toContain(">No daily cap (up to 60 calls a minute)<");
  expect(html).not.toContain("read-only connector)");
});

// Dec 23: the bet search inside New alert read Polymarket only, so nobody could make a price alert on a Kalshi bet there.
test("New alert finds Kalshi bets for a price alert, and never for the two alerts that can't watch one", async ({ page }) => {
  await signUpPro(page, `alert-kalshi-${Date.now()}@example.com`);
  await page.goto("/alerts");
  await page.getByRole("button", { name: "New alert" }).click();
  const dialog = page.getByRole("dialog"), hit = dialog.getByRole("button", { name: /Colts at Texans: Houston to win.*Kalshi/ });
  // Dec 24: the form asks only what most people need; the rest is under More options, and an alert that can't watch a Kalshi bet isn't offered
  await expect(dialog.getByText("The estimated return changes")).toHaveCount(0);
  await expect(dialog.getByLabel("Cooldown in minutes")).toBeHidden();
  await expect(dialog.getByRole("switch", { name: "Alert is on" })).toHaveCount(0);
  await dialog.getByText("A bet gets cheaper").click();
  await dialog.getByLabel("Search bets").fill("texans");
  await hit.click({ timeout: 30_000 });
  await expect(dialog.getByText("Colts at Texans: Houston to win")).toBeVisible();   // the picked bet, named the way its own page names it
  await dialog.getByLabel("Target price, as a percent").fill("70");
  await dialog.getByRole("button", { name: "Create alert" }).click();
  await expect(dialog).toBeHidden();
  const { alert_rules } = await (await page.request.get("/api/data")).json();
  expect(alert_rules).toHaveLength(1);
  expect(alert_rules[0]).toMatchObject({ kind: "market_price", market_id: "kalshi:KXNFLGAME-26DEC00-X", side_index: 0, name: "Colts at Texans: Houston to win", threshold: 0.7 });

  // someone who already has the other kind keeps it: its search never offers a Kalshi bet, which has no estimated return to watch
  const r = alert_rules[0], row = { enabled: true, query: null, channels: r.channels, webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null };
  const old = await page.request.post("/api/data/alert_rules", { data: { ...row, kind: "edge_change", market_id: null, side_index: null, name: "Old kind", threshold: 5 }, headers: { origin: new URL(page.url()).origin } });
  expect(old.ok(), await old.text()).toBe(true);
  await page.reload();
  await page.getByRole("listitem").filter({ hasText: "Old kind" }).getByRole("button", { name: "Edit" }).click();
  await expect(dialog.getByRole("switch", { name: "Alert is on" })).toBeVisible();
  await dialog.getByLabel("Search bets").fill("texans");
  await expect(dialog.locator("li button").first()).toBeVisible({ timeout: 30_000 });
  await expect(hit).toHaveCount(0);
});
