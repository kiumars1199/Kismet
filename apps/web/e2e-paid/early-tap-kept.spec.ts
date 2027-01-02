// Dec 26: on a weak signal Sign up and Log in are on screen about five seconds before their scripts, and a password manager fills both
// boxes in one tap. A tap on the button in that gap did nothing at all, and when the scripts arrived the form sat there as if it had never
// been pressed. The tap is kept now: "One moment…" at once (no scripts needed), and the form is sent when they arrive.
import { expect, test, type Page } from "./fixtures";

const LATE_MS = 4_000;
const scriptsArriveLate = (page: Page) => page.route("**/_next/static/chunks/**", async (route) => {
  await new Promise((ok) => setTimeout(ok, LATE_MS));
  await route.continue().catch(() => {});
});

test("sign up, tapped before the scripts: it says 'One moment…' at once, nothing is lost or reloaded, and the account is made when they arrive", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 440, height: 956 });
  const email = `early${Date.now()}@example.com`;
  const sent: string[] = [], pages: string[] = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (r.method() === "POST" && u.pathname.startsWith("/api/auth/")) sent.push(u.pathname); if (r.isNavigationRequest()) pages.push(u.pathname); });
  await scriptsArriveLate(page);
  await page.goto("/signup", { waitUntil: "commit" });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input[type=password]").fill("walk password 1");
  await page.getByRole("checkbox").check();
  const y = await page.evaluate(() => window.scrollY);
  const button = page.getByTestId("early-send");
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await button.click();

  // at once, with no scripts on the page yet
  await expect(page.getByTestId("early-send-wait")).toBeVisible({ timeout: 1_000 });
  expect(await page.evaluate(() => window.scrollY)).toBe(y);   // the page did not jump
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
  expect(sent).toEqual([]);

  // the scripts arrive: sent once, as if tapped then
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  expect(sent).toEqual(["/api/auth/password"]);
  expect(pages).toEqual(["/signup"]);   // the page was asked for once: never loaded again
  await expect(page).toHaveURL(/\/signup$/);   // the mark is out of the address
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  expect(url).toBeTruthy();   // the email really went
});

test("log in, tapped before the scripts: the answer comes when they arrive, and a reload does not send it again", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 440, height: 956 });
  const sent: string[] = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (r.method() === "POST" && u.pathname.startsWith("/api/auth/")) sent.push(u.pathname); });
  await scriptsArriveLate(page);
  await page.goto("/login", { waitUntil: "commit" });
  await page.getByLabel("Email", { exact: true }).fill(`nobody${Date.now()}@example.com`);
  await page.locator("input[type=password]").fill("not the password");
  await page.getByTestId("early-send").click();
  await expect(page.getByTestId("early-send-wait")).toBeVisible({ timeout: 1_000 });
  await expect(page.getByTestId("early-forgot-wait")).toBeHidden();   // only the one that was tapped
  await expect(page.getByRole("alert").filter({ hasText: "Wrong email or password." })).toBeVisible({ timeout: 30_000 });
  expect(sent).toEqual(["/api/auth/password"]);
  await expect(page).toHaveURL(/\/login$/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1_000);
  expect(sent).toEqual(["/api/auth/password"]);
});

test("not tapped: the form waits, and the button works as before once the scripts are there", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const sent: string[] = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (r.method() === "POST" && u.pathname.startsWith("/api/auth/")) sent.push(u.pathname); });
  await page.goto("/login");
  const button = page.getByRole("button", { name: "Log in", exact: true });
  await expect(button).toHaveAttribute("type", "submit", { timeout: 30_000 });
  await expect(page.getByText("One moment…")).toHaveCount(0);
  expect(sent).toEqual([]);
  await page.getByLabel("Email", { exact: true }).fill(`nobody${Date.now()}@example.com`);
  await page.locator("input[type=password]").fill("not the password");
  await button.click();
  await expect(page.getByRole("alert").filter({ hasText: "Wrong email or password." })).toBeVisible();
  expect(sent).toEqual(["/api/auth/password"]);
});

// The two things on Log in that need no typing first, so they are the likeliest to be tapped at once. Their early taps did nothing either.
test("log in, 'Email link' tapped before the scripts: it dims at once, and the tab is open when they arrive", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await scriptsArriveLate(page);
  await page.goto("/login", { waitUntil: "commit" });
  const early = page.getByTestId("early-tab");
  expect((await early.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const y = await page.evaluate(() => window.scrollY);
  await early.click();
  await expect(early).toHaveCSS("opacity", "0.6", { timeout: 1_000 });   // at once, with no scripts on the page yet
  expect(await page.evaluate(() => window.scrollY)).toBe(y);
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("tab", { name: "Email link" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/\/login$/);
});

test("log in, 'Forgot password?' tapped before the scripts: 'One moment…' at once, and the reset email is sent once when they arrive", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 440, height: 956 });
  const email = `forgot${Date.now()}@example.com`;
  const sent: string[] = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (r.method() === "POST" && u.pathname.startsWith("/api/auth/")) sent.push(u.pathname); });
  await scriptsArriveLate(page);
  await page.goto("/login", { waitUntil: "commit" });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByTestId("early-forgot").click();
  await expect(page.getByTestId("early-forgot-wait")).toBeVisible({ timeout: 1_000 });
  await expect(page.getByTestId("early-send-wait")).toBeHidden();   // only the one that was tapped
  expect(sent).toEqual([]);
  await expect(page.getByRole("status").filter({ hasText: /reset link/i })).toBeVisible({ timeout: 30_000 });
  expect(sent).toEqual(["/api/auth/reset"]);
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
  await expect(page).toHaveURL(/\/login$/);
});

// The scripts have started, but for an instant the page still shows the links, until it is drawn again with real buttons. A tap in that
// instant put the mark in the address after it had been looked for: nothing happened, and it stayed there. Acted on whenever it appears.
test("a mark that lands just after the scripts have started is acted on, and taken out of the address", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toHaveAttribute("type", "submit", { timeout: 30_000 });   // the scripts are there
  await page.evaluate(() => { window.location.hash = "#email-link"; });
  await expect(page.getByRole("tab", { name: "Email link" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole("tab", { name: "Password" }).click();
  await page.evaluate(() => { window.location.hash = "#forgot"; });
  await expect(page.getByRole("status").filter({ hasText: "Enter your email above" })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test("'Forgot password?' and 'Email link' tapped the instant they show, ten times each: never lost", async ({ browser }) => {
  test.setTimeout(180_000);
  for (let i = 0; i < 10; i++) for (const what of ["forgot", "tab"] as const) {
    const ctx = await browser.newContext({ viewport: { width: 440, height: 956 } });
    const page = await ctx.newPage();
    await page.goto("/login", { waitUntil: (["commit", "domcontentloaded", "load"] as const)[i % 3] });
    const el = what === "forgot" ? page.getByText("Forgot password?", { exact: true }) : page.getByRole("tab", { name: "Email link" });
    await el.click();
    if (what === "forgot") await expect(page.getByRole("status").filter({ hasText: "Enter your email above" }), `run ${i}`).toBeVisible({ timeout: 15_000 });
    else await expect(page.getByRole("tab", { name: "Email link" }), `run ${i}`).toHaveAttribute("aria-selected", "true", { timeout: 15_000 });
    await expect(page).toHaveURL(/\/login$/);
    await ctx.close();
  }
});

test("sign up, 'Show' tapped before the scripts: it dims at once, and the password is shown, still typed, when they arrive", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 440, height: 956 });
  const pages: string[] = [];
  page.on("request", (r) => { if (r.isNavigationRequest()) pages.push(new URL(r.url()).pathname); });
  await page.route("**/_next/static/chunks/**", async (route) => { await new Promise((ok) => setTimeout(ok, 4_000)); await route.continue().catch(() => {}); });
  await page.goto("/signup", { waitUntil: "commit" });
  const box = page.locator("input[autocomplete='new-password']");
  await box.fill("walk password 1");
  const show = page.getByRole("button", { name: "Show password" });
  const where = (await show.boundingBox())!;
  const y = await page.evaluate(() => window.scrollY);
  await show.click();
  await expect(show).toHaveCSS("opacity", "0.6", { timeout: 1_000 });   // at once, with no scripts on the page yet
  expect(await page.evaluate(() => window.scrollY)).toBe(y);
  await expect(box).toHaveAttribute("type", "password");

  await expect(box).toHaveAttribute("type", "text", { timeout: 30_000 });
  await expect(box).toHaveValue("walk password 1");
  await expect(show).toHaveText("Hide");
  await expect(show).toHaveCSS("opacity", "1");   // never left dimmed
  const after = (await show.boundingBox())!;
  expect(Math.abs(after.x - where.x) + Math.abs(after.y - where.y) + Math.abs(after.width - where.width) + Math.abs(after.height - where.height)).toBeLessThanOrEqual(2);
  await expect(page).toHaveURL(/\/signup$/);
  expect(pages).toEqual(["/signup"]);
  await show.click();   // and it goes on working as before
  await expect(box).toHaveAttribute("type", "password");
});

test("'Show' tapped the instant the page shows, ten times: never lost", async ({ browser }) => {
  test.setTimeout(180_000);
  for (let i = 0; i < 10; i++) {
    const ctx = await browser.newContext({ viewport: { width: 440, height: 956 } });
    const page = await ctx.newPage();
    await page.goto(i % 2 ? "/login" : "/signup", { waitUntil: (["commit", "domcontentloaded", "load"] as const)[i % 3] });
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(page.locator("input[autocomplete$='-password']"), `run ${i}`).toHaveAttribute("type", "text", { timeout: 15_000 });
    await expect(page, `run ${i}`).toHaveURL(/\/(login|signup)$/);
    await ctx.close();
  }
});
