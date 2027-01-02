// Dec 24: cards far down a phone's list aren't laid out until they come near (.card-offscreen in app/globals.css). Nothing may be cut off or jump.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });
const how = (el: Element) => getComputedStyle(el.closest("li")!).contentVisibility;

test("440px: cards are skipped off screen; the star's note and the focus ring are not cut off", async ({ page }) => {
  await page.goto("/markets");
  const cards = page.locator("li:visible > [data-row]");
  await expect(cards.nth(4)).toBeAttached();
  expect(await cards.nth(1).evaluate(how)).toBe("auto");
  await cards.nth(1).locator("button[data-watch]").click();
  await expect(cards.nth(1).getByRole("status")).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());   // an iPhone doesn't focus a tapped button
  expect(await cards.nth(1).evaluate(how)).toBe("visible");
  await cards.nth(0).locator("a").first().focus();
  expect(await cards.nth(0).evaluate(how)).toBe("visible");
});

test("440px: a card far down opens its bet, and scrolling back up from the middle moves nothing", async ({ page }) => {
  await page.goto("/markets");
  await expect(page.locator("li:visible > [data-row]").first()).toBeVisible();
  await page.waitForTimeout(800);
  await page.evaluate(() => scrollTo(0, 7000));
  await page.waitForTimeout(300);
  const worst = await page.evaluate(async () => {
    let w = 0;
    for (let i = 0; i < 25; i++) {
      const el = [...document.querySelectorAll("[data-row]")].find((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.top > 250 && r.top < 650; });
      if (!el) { scrollBy(0, -250); continue; }
      const top = el.getBoundingClientRect().top, y = scrollY;
      scrollBy(0, -250);
      await new Promise((k) => requestAnimationFrame(() => requestAnimationFrame(k)));
      w = Math.max(w, Math.abs(el.getBoundingClientRect().top - top + (scrollY - y)));
    }
    return w;
  });
  expect(worst).toBeLessThan(45);   // one taller card (225 px, not 185) coming in above
  await page.evaluate(() => scrollTo(0, 5000));
  const far = page.locator("li:visible > [data-row]").nth(28);
  await far.locator("a").first().click();
  await expect(page).toHaveURL(/m=/);
  await expect(page.getByRole("dialog")).toBeVisible();
});

// Dec 28: the browser puts back a distance from the top, and the cards not drawn yet have a guessed height, so Back landed about 350px further on.
for (const width of [390, 440]) {
  test(`${width}px: Back from Check a bet is at the card it was opened from`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/markets");
    await expect(page.locator("li:visible > [data-row]").first()).toBeVisible();
    await page.waitForTimeout(800);
    for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(100); }   // as a thumb scrolls: the cards on the way are drawn
    await page.waitForTimeout(400);
    const links = page.locator('li:visible > [data-row] a[href*="/check?m="]');
    const n = await links.evaluateAll((all) => all.findIndex((e) => e.getBoundingClientRect().top > 250));
    const top = (await links.nth(n).boundingBox())!.y;
    await links.nth(n).click();
    await expect(page).toHaveURL(/\/check\?m=/);
    await page.goBack();
    await expect(page).toHaveURL(/\/markets/);
    await expect.poll(async () => Math.abs((await links.nth(n).boundingBox())!.y - top)).toBeLessThan(5);
  });
}

// Dec 31: the page came with all 194 cards, 1.4 MB, and a slow phone was busy half a second before the first could be tapped.
test("440px: the page comes with the first cards and the room of the rest; the rest fills in and nothing moves", async ({ page, request }) => {
  const html = await (await request.get("/markets")).text();
  const sent = (html.match(/data-row="true"[^>]*data-market-id|data-market-id="[^"]*"[^>]*data-row/g) ?? html.match(/ data-row/g) ?? []).length;
  expect(sent).toBeGreaterThan(3);
  expect(html).toContain('data-testid="cards-room"');
  await page.addInitScript(() => {
    (window as never as { __cls: number }).__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as never as { __cls: number }).__cls += (e as never as { value: number }).value; }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/markets");
  await expect(page.getByTestId("cards-room")).toHaveCount(0);
  expect(await page.locator("li:visible > [data-row]").count()).toBeGreaterThan(sent);
  expect(await page.evaluate(() => (window as never as { __cls: number }).__cls)).toBeLessThan(0.01);
});
