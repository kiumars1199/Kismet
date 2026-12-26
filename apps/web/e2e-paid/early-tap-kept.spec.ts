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
  await expect(page.getByText("One moment…")).toBeVisible({ timeout: 1_000 });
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
  await expect(page.getByText("One moment…")).toBeVisible({ timeout: 1_000 });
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
