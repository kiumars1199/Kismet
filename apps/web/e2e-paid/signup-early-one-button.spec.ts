// Before the page's code arrives, Sign up and Log in showed two buttons, "Create account" and "Email me a sign-in link" (Dec 28, from the
// Dec 27 early-tap change): the second was meant to be hidden until the Email link tab is tapped. When the code arrived it went, and
// everything below jumped up 54 px (layout shift 0.023 on a slow phone).
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

for (const at of ["/signup", "/login"]) {
  test.describe(`${at} before its code`, () => {
    test.use({ javaScriptEnabled: false });
    test("one button; the Email link tab swaps it for the other", async ({ page }) => {
      await page.goto(at);
      await expect(page.getByTestId("early-send")).toBeVisible();
      await expect(page.getByTestId("early-send-link")).toBeHidden();
      const below = (await page.getByRole("link", { name: at === "/signup" ? "Log in" : "Sign up" }).last().boundingBox())!.y;
      await page.getByTestId("early-tab").click();   // a link to #email-link: works with no code
      await expect(page.getByTestId("early-send-link")).toBeVisible();
      await expect(page.getByTestId("early-send")).toBeHidden();
      expect(below).toBeGreaterThan(0);
    });
  });

  test(`${at}: nothing moves when the code arrives`, async ({ page, browser }) => {
    const bare = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 440, height: 956 } });
    const before = await bare.newPage();
    await before.goto(at);
    const foot = async (p: typeof page) => Math.round((await p.getByRole("contentinfo").boundingBox())!.y);
    const y0 = await foot(before);
    await bare.close();
    await page.goto(at);
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("early-send")).toHaveCount(0);   // the real button now
    expect(await foot(page), "the footer is where it was before the code").toBe(y0);
  });
}
