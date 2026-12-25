// A link tapped inside TikTok opens in TikTok's own browser, where Google refuses to sign anyone in: "Continue with Google" ended on a
// Google error page (Dec 25). There, Sign up and Log in show a note in its place; a real browser keeps the button.
import { expect, test } from "./fixtures";

const TIKTOK = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_34.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US isDarkMode/1 WKWebView/1 BytedanceWebview/d8a21c6";

test("inside TikTok's browser the sign-up and log-in forms explain Google instead of offering it", async ({ browser }) => {
  const ctx = await browser.newContext({ userAgent: TIKTOK, viewport: { width: 375, height: 667 }, extraHTTPHeaders: { "x-e2e-device": `tiktok-${Date.now()}` } });
  const page = await ctx.newPage();
  for (const [path, button] of [["/signup", "Create account"], ["/login", "Log in"]] as const) {
    // admin.spec switches the announcement bar (41 px) on and off on this same server, and a ready-made page can keep the copy with it for one more
    // visit: the space below is measured on the page without it (Dec 25: failed two runs, always by 35 px)
    await expect(async () => {
      await page.goto(path);
      await expect(page.getByTestId("in-app-note")).toBeVisible();
      expect(await page.getByTestId("site-banner").count()).toBe(0);
    }).toPass({ timeout: 60_000 });
    const note = page.getByTestId("in-app-note");
    await expect(note).toContainText("Google sign-in doesn't work inside TikTok.");
    await expect(note).toContainText("or use your email below");
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
    // a small phone: the note is taller than the button it replaces, and the main button must still sit above the bottom bar
    const main = (await page.getByRole("button", { name: button, exact: true }).boundingBox())!;
    const bar = (await page.locator("nav").filter({ hasText: "Pricing" }).last().boundingBox())!;
    expect(main.y + main.height, `${button} clears the bottom bar`).toBeLessThanOrEqual(bar.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll").toBe(true);
  }
  // the email form works there as it always did
  const email = `tiktok-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  // and the way back to the button, should the browser be read wrongly
  await page.goto("/login");
  await page.getByRole("button", { name: "Try Google anyway" }).click();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await ctx.close();
});

test("a real browser keeps Continue with Google and shows no note", async ({ page }) => {
  for (const path of ["/signup", "/login"]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("in-app-note")).toHaveCount(0);
  }
});
