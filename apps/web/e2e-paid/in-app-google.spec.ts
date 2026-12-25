// A link tapped inside TikTok opens in TikTok's own browser, where Google refuses to sign anyone in: "Continue with Google" ended on a
// Google error page (Dec 25). There, Sign up and Log in show a note in its place; a real browser keeps the button.
import { expect, test, type Page } from "./fixtures";

const TIKTOK = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_34.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US isDarkMode/1 WKWebView/1 BytedanceWebview/d8a21c6";

/** Every block of the form with its height, top to bottom, plus what could change them: width, fonts, scroll. */
const blocks = (page: Page) => page.evaluate(() => {
  const h = (n: Element) => Math.round(n.getBoundingClientRect().height);
  const name = (n: Element) => (n.getAttribute("data-testid") ?? n.tagName.toLowerCase()) + (n.id ? `#${n.id}` : "");
  const section = document.querySelector("main section") ?? document.querySelector("main")!;
  const walk = (n: Element, depth: number): string[] => [...n.children].flatMap((c) => h(c) === 0 ? [] : [`${"·".repeat(depth)}${name(c)}=${h(c)}`, ...(depth < 2 ? walk(c, depth + 1) : [])]);
  return `width ${innerWidth}/${document.documentElement.clientWidth}, height ${innerHeight}, fonts ${document.fonts.status} (${[...document.fonts].filter((f) => f.status === "loaded").length} loaded), `
    + `body font ${getComputedStyle(document.body).fontFamily.split(",")[0]}, scrollY ${scrollY}, section top ${Math.round(section.getBoundingClientRect().top)} | ${walk(section, 0).join(" ")}`;
});

test("inside TikTok's browser the sign-up and log-in forms explain Google instead of offering it", async ({ browser }) => {
  const ctx = await browser.newContext({ userAgent: TIKTOK, viewport: { width: 375, height: 667 }, extraHTTPHeaders: { "x-e2e-device": `tiktok-${Date.now()}` } });
  const page = await ctx.newPage();
  for (const [path, button] of [["/signup", "Create account"], ["/login", "Log in"]] as const) {
    await page.goto(path);
    const note = page.getByTestId("in-app-note");
    await expect(note).toContainText("Google sign-in doesn't work inside TikTok.");
    await expect(note).toContainText("Use your email below");
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
    // CI measured this page 41 px taller than any other machine, twice, and not on every run (Dec 25). The line below prints where every
    // block sits at the moment the note shows and again once the fonts are in, so the next such run says which block it was.
    console.log(`${path} when the note shows: ${await blocks(page)}`);
    await page.evaluate(() => document.fonts.ready);
    console.log(`${path} with fonts in: ${await blocks(page)}`);
    // a small phone: the note is taller than the button it replaces, and the main button must still sit above the bottom bar
    const main = (await page.getByRole("button", { name: button, exact: true }).boundingBox())!;
    const bar = (await page.locator("nav").filter({ hasText: "Pricing" }).last().boundingBox())!;
    // with room to spare: 6 px was all there was, and one tall line in the note put the button under the bar (CI, Dec 25)
    expect(main.y + main.height, `${button} clears the bottom bar with room to spare`).toBeLessThanOrEqual(bar.y - 30);
    expect((await note.boundingBox())!.height, "the note is short on a small phone").toBeLessThanOrEqual(80);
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
