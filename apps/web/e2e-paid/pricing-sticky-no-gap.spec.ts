// Pricing on a phone (Dec 28, visual review): the sticky "Start Pro trial" bar stood 82px off the bottom and the tab bar under it is
// shorter, so a strip of the page showed through between the two, with the compare table's words cut in half.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("nothing of the page shows between the sticky plan bar and the tab bar", async ({ page }) => {
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  await page.getByRole("heading", { name: "Compare plans" }).scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 300);
  const bar = page.getByTestId("plans-sticky");
  await expect(bar).toBeVisible();
  const gap = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid="plans-sticky"]')!.getBoundingClientRect();
    const nav = [...document.querySelectorAll('nav[aria-label="Main"]')].map((n) => n.getBoundingClientRect()).filter((r) => r.height > 0 && r.top > innerHeight / 2)[0];
    const out: string[] = [];
    for (let y = Math.ceil(bar.bottom) + 1; y < Math.floor(nav.top) - 1; y += 3) {
      const el = document.elementFromPoint(220, y)!;
      if (!el.closest('[data-testid="plans-sticky"]') && !el.closest("nav")) out.push(`${y}: ${el.tagName} ${(el.textContent ?? "").slice(0, 20)}`);
    }
    return { strip: Math.round(nav.top - bar.bottom), through: out };
  });
  expect(gap.through, `a ${gap.strip}px strip`).toEqual([]);
});
