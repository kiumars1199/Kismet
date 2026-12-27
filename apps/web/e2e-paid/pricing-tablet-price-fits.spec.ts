// Pricing on a tablet (Dec 27). At 768 px the three plan cards were about 225 px wide: "Premium" and "$199.99/yr" did not fit on one line,
// and the "/yr" was cut off at the card's edge. The cards are one under another until 1024 px, three across from there.
import { expect, test } from "./fixtures";

const insideCard = async (page: import("@playwright/test").Page) =>
  page.evaluate(() => [...document.querySelectorAll<HTMLElement>("section:has(> div > h2[id^=plan-])")].map((card) => {
    const c = card.getBoundingClientRect();
    const worst = Math.max(...[...card.querySelectorAll<HTMLElement>("span, h2, a, button, li, p")].map((el) => el.getBoundingClientRect().right));
    return { id: card.querySelector("h2")!.id, over: Math.round(worst - c.right), top: Math.round(c.top), left: Math.round(c.left) };
  }));

for (const period of ["Yearly", "Monthly"]) {
  test(`768 px, ${period}: every price is whole, inside its card, and nothing scrolls sideways`, async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/pricing");
    await page.getByRole("radio", { name: new RegExp(period) }).click();
    const cards = await insideCard(page);
    expect(cards.map((c) => c.id)).toEqual(["plan-pro", "plan-premium", "plan-free"]);
    for (const c of cards) expect(c.over, `${c.id}: nothing past the card's right edge`).toBeLessThanOrEqual(0);
    expect(new Set(cards.map((c) => c.left)).size, "one under another").toBe(1);
    await expect(page.getByTestId("price-period-premium")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
  });
}

test("1024 px and 1280 px: three cards side by side, every price inside its card", async ({ page }) => {
  for (const width of [1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/pricing");
    const cards = await insideCard(page);
    for (const c of cards) expect(c.over, `${width}: ${c.id}`).toBeLessThanOrEqual(0);
    expect(new Set(cards.map((c) => c.top)).size, `${width}: side by side`).toBe(1);
    expect(new Set(cards.map((c) => c.left)).size).toBe(3);
  }
});
