// Cookies turned off (Safari's "Block All Cookies"): signing in looked like it worked and the next page was signed out again, with no
// reason given (Dec 25). Sign up and Log in say so; a browser with cookies on sees nothing new.
import { expect, test } from "./fixtures";

test("with cookies off, Sign up and Log in say so and keep the form", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, extraHTTPHeaders: { "x-e2e-device": `cookies-off-${Date.now()}` } });
  await ctx.addInitScript(() => Object.defineProperty(navigator, "cookieEnabled", { configurable: true, get: () => false }));
  const page = await ctx.newPage();
  for (const [path, button] of [["/signup", "Create account"], ["/login", "Log in"]] as const) {
    await page.goto(path);
    await expect(page.getByTestId("cookies-off")).toHaveText("Your browser is blocking cookies, so Kismet can't keep you signed in. Turn cookies on for this site, then reload this page.");
    await expect(page.getByRole("button", { name: button, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll").toBe(true);
  }
  await ctx.close();
});

test("with cookies on there is no note", async ({ page }) => {
  for (const path of ["/signup", "/login"]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();   // the form is ready
    await expect(page.getByTestId("cookies-off")).toHaveCount(0);
  }
});
