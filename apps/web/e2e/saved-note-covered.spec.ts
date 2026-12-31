// Dec 31: a tap on the star says "Saved to My list" right under it, where "Bet on Kalshi" begins on a phone: the button covered most of the words.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("'Saved to My list' is drawn over the bet button, and a tap there still reaches the button", async ({ page }) => {
  await page.goto("/?ven=kalshi");
  const card = page.locator('[data-kalshi="1"]').first();
  await card.locator("[data-watch]").tap();
  const note = card.getByText("Saved to My list");
  await expect(note).toBeVisible();
  // what is painted at the note's own corners: it lets taps through, so that is off for the look
  const seen = await note.evaluate((el) => {
    const r = el.getBoundingClientRect(), top = (x: number, y: number) => document.elementFromPoint(x, y) === el;
    const through = !top(r.x + r.width / 2, r.bottom - 3);
    el.style.pointerEvents = "auto";
    return { through, left: top(r.x + 6, r.bottom - 3), middle: top(r.x + r.width / 2, r.bottom - 3), right: top(r.right - 6, r.bottom - 3) };
  });
  expect(seen).toEqual({ through: true, left: true, middle: true, right: true });
});
