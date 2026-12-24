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
