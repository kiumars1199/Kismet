// A browser that refuses storage (Safari with "Block All Cookies", Chrome with site data blocked, some apps' built-in browsers) throws
// on the first touch of localStorage. Every page, the homepage included, showed "Something went wrong on our side": the parlay tray,
// which is on every page, restored a store that had no restore handle (components/combo/useCombo.ts, Dec 25).
import { expect, test } from "./fixtures";

const PAGES: [string, string][] = [["/", "Today's bets"], ["/pricing", "See every bet"], ["/about", "How it works"], ["/check", "Check a bet"], ["/check/combo", "Parlay checker"], ["/signup", "Create your free account"], ["/login", "Log in"]];

for (const [mode, script] of [
  ["throws", () => { for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(window, k, { configurable: true, get() { throw new DOMException("The operation is insecure.", "SecurityError"); } }); }],
  ["is missing", () => { for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(window, k, { configurable: true, value: null }); }],
] as const) {
  test(`storage ${mode}: every public page still opens and works`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `no-storage-${Date.now()}` } });
    await ctx.addInitScript(script);
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    for (const [path, heading] of PAGES) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }), path).toContainText(heading);
      await page.waitForLoadState("networkidle");   // the tray loads after the page: that is when it broke
      await expect(page.getByText("Something went wrong"), path).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 1 }), path).toContainText(heading);
    }
    // and the pages do things: the plan switch on Pricing, the sign-up form
    await page.goto("/pricing");
    await page.getByRole("radio", { name: /Monthly/ }).click();
    await expect(page.getByRole("radio", { name: /Monthly/ })).toBeChecked();
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
    const email = `no-storage-${Date.now()}@example.com`;
    await page.goto("/signup");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator('input[type="password"]').fill("a long password 1");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    expect(errors).toEqual([]);
    await ctx.close();
  });
}
