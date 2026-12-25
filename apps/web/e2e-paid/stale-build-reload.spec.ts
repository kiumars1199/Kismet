// Every deploy replaces the site's script files. A tab opened before it asks for an old one the first time it goes to a page it has not
// shown yet. The visitor landed on "Something went wrong on our side", and "Try again" failed again (Dec 25). Here the old files answer
// 404 for one tap, as after a deploy; the page reloads itself and the visitor is where they tapped to.
import { expect, test } from "./fixtures";

test("a tab open across a deploy: tapping to another page reloads into it, no error page", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, hasTouch: true, extraHTTPHeaders: { "x-e2e-device": `stale-${Date.now()}` } });
  const page = await ctx.newPage();
  let gone = false, refused = 0, reloads = 0;
  await ctx.route("**/_next/static/chunks/**", (route) => { if (!gone) return route.continue(); refused++; return route.fulfill({ status: 404, body: "gone" }); });
  page.on("load", () => { reloads++; });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Today's bets");
  await page.waitForLoadState("networkidle");
  reloads = 0;
  gone = true;   // the deploy
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Pricing" }).tap();
  await expect.poll(() => refused, { message: "the tap asked for a file that is gone" }).toBeGreaterThan(0);
  gone = false;   // the new files are served
  await expect(page.getByRole("heading", { level: 1 })).toContainText("See every bet", { timeout: 20_000 });
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  expect(reloads, "one reload, not a loop").toBe(1);
  // and the page works: the plan switch
  await page.getByRole("radio", { name: /Monthly/ }).click();
  await expect(page.getByRole("radio", { name: /Monthly/ })).toBeChecked();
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
