// Dec 22: a save that failed (connection dropped) said nothing. Now one line says so, above an open window too.
import { expect, test, type Page } from "./fixtures";

async function signIn(page: Page, email: string) {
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

const HOME = "/?x0=1.1&x1=1.5&s=win_prob.desc&t=sports.nfl&ven=kalshi";
const CARD = '[data-kalshi][data-market-id="kalshi:KXNFLGAME-26DEC00-X"]';

test("a note that can't be saved says so, on top of an open window, then goes away; the next one saves", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `save-failed-${Date.now()}@example.com`);
  await page.goto(HOME);
  await page.locator(CARD).locator("[data-watch]").click();
  await expect(page.locator(CARD).locator("[data-watch]")).toHaveAttribute("aria-pressed", "true");
  await page.goto("/watchlist");
  const note = page.getByPlaceholder("Why you saved it");
  await page.route("**/api/data/watchlist/*", (r) => r.abort());
  // a modal window like "Edit bet" is open while the save fails: the message must show above it
  await page.evaluate(() => { const d = document.createElement("dialog"); d.id = "win"; d.style.cssText = "width:100vw;height:100vh;max-width:none;max-height:none"; document.body.append(d); });
  await note.fill("first");
  await page.evaluate(() => (document.getElementById("win") as HTMLDialogElement).showModal());
  const msg = page.getByTestId("save-failed");
  await expect(msg).toBeVisible();
  await expect(msg).toHaveText("Couldn't save that. Check your connection and try again.");
  expect(await msg.evaluate((el) => { const b = el.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && el.matches(":popover-open"); })).toBe(true);   // in the top layer, opened after the window: above it
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.evaluate(() => (document.getElementById("win") as HTMLDialogElement).close());
  await expect(msg).toBeHidden({ timeout: 10_000 });

  await page.unroute("**/api/data/watchlist/*");
  const saved = page.waitForResponse((r) => r.url().includes("/api/data/watchlist/") && r.request().method() === "PATCH");
  await note.fill("second");
  await note.blur();
  expect((await saved).status()).toBe(200);
  await expect(msg).toBeHidden();

  // Settings too: its saves queue behind each other, and a failed one said nothing (Dec 23)
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  const theme = page.getByRole("radio", { name: "Light" }).or(page.getByRole("button", { name: "Light", exact: true })).first();
  await page.route("**/api/data/profile", (r) => r.abort());
  await theme.click();
  await expect(msg).toHaveText("Couldn't save that. Check your connection and try again.");
});

test("signed out while the page was open: a save says so and Log in comes back here (it said to check the connection)", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signIn(page, `signed-out-save-${Date.now()}@example.com`);
  await page.goto(HOME);
  const star = page.locator(CARD).locator("[data-watch]");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await page.context().clearCookies();
  await star.click();
  const msg = page.getByTestId("save-failed");
  await expect(msg).toContainText("You're signed out, so that wasn't saved.");
  await expect(star).toHaveAttribute("aria-pressed", "true");   // still saved
  await expect(page.getByText("Couldn't remove. Try again.")).toHaveCount(0);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await msg.getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2F%3F/);
});
