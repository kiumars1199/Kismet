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

// Dec 25: a file fails to load for another reason too. Safari stops a page's unfinished loads the moment the person taps something that
// leaves it; that looked like a deploy, and the reload cancelled where they were going. Here the files are cut off in transit while the
// server still has them: the page asks the server, hears they are there, and does not reload by itself.
test("a file cut off in transit, still on the server: no reload by itself, and Reload gets the page", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, hasTouch: true, extraHTTPHeaders: { "x-e2e-device": `cut-${Date.now()}` } });
  const page = await ctx.newPage();
  let cut = false, dropped = 0, asked = 0, documents = 0;
  await ctx.route("**/*", (route) => {
    const req = route.request();
    if (req.resourceType() === "document") documents++;
    if (cut && req.url().includes("/_next/static/chunks/")) {
      if (req.method() === "HEAD") { asked++; return route.continue(); }   // the question to the server gets its real answer: 200
      dropped++;
      return route.abort("connectionreset");
    }
    return route.continue();
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today's bets");
  await page.waitForLoadState("networkidle");
  const before = documents;
  cut = true;
  const link = page.getByRole("contentinfo").getByRole("link", { name: "Refunds" });
  await link.scrollIntoViewIfNeeded();
  await link.tap();
  await expect(page.getByRole("heading", { name: "This page didn't finish loading" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Kismet was just updated")).toHaveCount(0);
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  expect(dropped, "the tap asked for files that were cut off").toBeGreaterThan(0);
  expect(asked, "the server was asked whether the file is still there").toBe(1);
  await page.waitForTimeout(1500);
  expect(documents, "the page did not reload by itself").toBe(before);
  expect(await page.evaluate(() => sessionStorage.getItem("me:reloaded-for-build")), "the once-a-minute reload is not used up").toBeNull();
  cut = false;   // the connection is back
  await page.getByTestId("reload-for-update").tap();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Refund/, { timeout: 20_000 });
  await ctx.close();
});

// The case itself, as close as Chromium gets to it: a file is still loading when the person leaves for another page, the new page is
// slow to answer (3 s: longer than the short wait before a reload), and the unfinished load is dropped meanwhile. The browser does not
// say the page is being left, as phones often don't (the longer wait depends on that). They must arrive where they were going.
test("leaving the page while a file is still loading, on a slow connection: you arrive where you were going", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, hasTouch: true, extraHTTPHeaders: { "x-e2e-device": `leave-${Date.now()}` } });
  const page = await ctx.newPage();
  await ctx.addInitScript(() => { window.addEventListener("beforeunload", (e) => e.stopImmediatePropagation(), true); });   // leaving is not announced
  let hold = false, homeLoads = 0;
  const held: Array<() => void> = [];
  await ctx.route("**/*", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.resourceType() === "document" && path === "/") homeLoads++;
    if (req.resourceType() === "document" && path === "/about") { await new Promise((ok) => setTimeout(ok, 3000)); return route.continue(); }   // a slow page
    if (hold && req.method() !== "HEAD" && path.startsWith("/_next/static/chunks/")) { held.push(() => void route.abort("aborted").catch(() => {})); return; }
    return route.continue();
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today's bets");
  await page.waitForLoadState("networkidle");
  hold = true;
  const link = page.getByRole("contentinfo").getByRole("link", { name: "Refunds" });
  await link.scrollIntoViewIfNeeded();
  await link.tap();   // starts loading a file that will not finish
  await expect.poll(() => held.length, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.evaluate(() => { window.location.assign("/about"); });   // the person leaves for another page
  await page.waitForTimeout(300);
  for (const drop of held) drop();   // the browser drops the unfinished load
  await expect(page).toHaveURL(/\/about$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("How it works");
  expect(homeLoads, "the page they left was not loaded again").toBe(1);
  await ctx.close();
});
