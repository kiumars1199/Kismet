// Every deploy replaces the site's script files. A tab opened before it asks for an old one the first time it goes to a page it has not
// shown yet. The visitor landed on "Something went wrong on our side", and "Try again" failed again (Dec 25). Here the old files answer
// 404 for one tap, as after a deploy; the page reloads itself and the visitor is where they tapped to.
import { expect, test } from "./fixtures";

test("a tab open across a deploy: tapping to another page reloads into it, no error page", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, hasTouch: true, extraHTTPHeaders: { "x-e2e-device": `stale-${Date.now()}` } });
  const page = await ctx.newPage();
  // After the deploy the old script files are gone for good; a page loaded afresh gets the new ones. Here the names are the same, so
  // "gone" lasts until the next full page load.
  let gone = false, refused = 0, reloads = 0;
  await ctx.route("**/*", (route) => {
    const req = route.request();
    if (req.resourceType() === "document" && gone) { gone = false; reloads++; }
    if (gone && req.url().includes("/_next/static/chunks/")) { refused++; return route.fulfill({ status: 404, body: "gone" }); }
    return route.continue();
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today's bets");
  await page.waitForLoadState("networkidle");
  gone = true;   // the deploy
  // a page this tab has not fetched ahead: its link is at the bottom, out of view until now
  const link = page.getByRole("contentinfo").getByRole("link", { name: "Refunds" });
  await link.scrollIntoViewIfNeeded();
  await link.tap();
  await expect(page).toHaveURL(/\/refunds$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Refund/, { timeout: 20_000 });
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  expect(refused, "the tap asked for files that were gone").toBeGreaterThan(0);
  expect(reloads, "one reload, not a loop").toBe(1);
  await ctx.close();
});

test("when the reload does not help, the page says what happened and offers Reload", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, hasTouch: true, extraHTTPHeaders: { "x-e2e-device": `stale-2-${Date.now()}` } });
  const page = await ctx.newPage();
  await ctx.addInitScript(() => { try { sessionStorage.setItem("me:reloaded-for-build", String(Date.now())); } catch { /* none */ } });   // it reloaded a moment ago
  let gone = false;
  await ctx.route("**/_next/static/chunks/**", (route) => (gone ? route.fulfill({ status: 404, body: "gone" }) : route.continue()));
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  gone = true;
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Pricing" }).tap();
  await expect(page.getByRole("heading", { name: "Kismet was just updated" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  gone = false;
  await ctx.addInitScript(() => { try { sessionStorage.removeItem("me:reloaded-for-build"); } catch { /* none */ } });
  await page.getByTestId("reload-for-update").tap();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("See every bet", { timeout: 20_000 });
  await ctx.close();
});

// Dec 25: Safari cancels a page's unfinished script files when a link is tapped, which looks like files that are gone. The reload then took the
// place of the page they tapped for. Here the files fail while the tapped page, slow to answer, is on its way.
test("script files that fail while another page is on its way: the visitor gets the page they tapped for", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `stale-3-${Date.now()}` } });
  const page = await ctx.newPage();
  let gone = false;
  await ctx.route("**/_next/static/chunks/**", (route) => (gone ? route.fulfill({ status: 404, body: "gone" }) : route.continue()));
  await ctx.route("**/terms", async (route) => { await new Promise((r) => setTimeout(r, 2_500)); gone = false; await route.continue().catch(() => {}); });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const link = page.getByRole("contentinfo").getByRole("link", { name: "Refunds" });
  await link.scrollIntoViewIfNeeded();
  gone = true;
  await link.evaluate((a: HTMLAnchorElement) => { a.click(); location.assign("/terms"); });   // a script fails while a full page load has begun
  await expect(page).toHaveURL(/\/terms$/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Terms/);
  await ctx.close();
});
