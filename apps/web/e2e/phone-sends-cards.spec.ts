// Dec 24: /markets and event pages sent a phone the hidden desktop table along with its cards. A phone gets the cards alone; a computer the
// table; and a phone wide enough for the table (turned sideways) still ends up with it.
import { expect, test } from "@playwright/test";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1";
const rows = (html: string) => ({ table: (html.match(/<table/g) ?? []).length, cards: (html.match(/data-row=/g) ?? []).length });

test("the server's /markets page: cards alone for a phone, both layouts for a computer", async ({ request }) => {
  const phone = await (await request.get("/markets", { headers: { "user-agent": IPHONE } })).text();
  const computer = await (await request.get("/markets", { headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140.0.0.0 Safari/537.36" } })).text();
  expect(rows(phone).table).toBe(0);
  expect(rows(phone).cards).toBeGreaterThan(5);
  expect(rows(computer).table).toBeGreaterThan(0);
  console.log(`/markets HTML: phone ${Math.round(phone.length / 1024)} KB, computer ${Math.round(computer.length / 1024)} KB`);
});

test.describe("on a phone", () => {
  test.use({ userAgent: IPHONE, viewport: { width: 440, height: 956 } });
  test("cards show, no table is built, and nothing in the page complains", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error" && /hydrat|did not match/i.test(m.text())) errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/markets");
    await expect(page.locator("[data-row]").first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(800);
    await expect(page.locator("main table")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  test("turned sideways past 768 px: the table takes over", async ({ page }) => {
    await page.setViewportSize({ width: 956, height: 440 });
    await page.goto("/markets");
    await expect(page.locator("main table").first()).toBeVisible({ timeout: 20_000 });
  });
});

// The table was a separate download for a day (never live): the page looked ready, but a computer's first click did nothing until the table's
// file came; with a boundary of its own around it the page jumped instead (0.49). This holds every separate piece back for a second.
test("on a computer: a click as the page appears works, and nothing jumps", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    (window as never as { __cls: number }).__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as never as { __cls: number }).__cls += (e as never as { value: number }).value; }).observe({ type: "layout-shift", buffered: true });
  });
  await page.route(/_next\/static\/chunks\/\d+\.[^/]+\.js/, async (r) => { await new Promise((ok) => setTimeout(ok, 1000)); await r.continue().catch(() => {}); });
  await page.goto("/markets", { waitUntil: "commit" });
  await page.getByRole("button", { name: /Hiding long shots/ }).click();
  await expect(page).toHaveURL(/wp=0(&|$)/);
  await page.goto("/markets");
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => (window as never as { __cls: number }).__cls)).toBeLessThan(0.05);
});
