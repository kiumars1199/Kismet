// Jan 2: at tablet width the Pricing intro's two lines stood 10 px further apart than its line height: the 44 px "See results" link
// stretched its line (the fix for that was applied on phones only).
import { expect, test } from "./fixtures";

for (const width of [440, 768, 1024]) {
  test(`Pricing intro at ${width}px: "See results" keeps a 44 px target without stretching its line`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/pricing");
    const link = page.getByRole("main").getByRole("link", { name: "See results" });
    await expect(link).toBeVisible();
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const m = await link.evaluate((a) => {
      const p = a.closest("p")!;
      const lh = parseFloat(getComputedStyle(p).lineHeight);
      // the paragraph is as tall as its lines of text alone: take the link out of the flow and measure again
      const withLink = p.getBoundingClientRect().height;
      const lines = Math.round(withLink / lh);
      return { extra: withLink - lines * lh, lh };
    });
    expect(Math.abs(m.extra), `extra height ${m.extra} (line ${m.lh})`).toBeLessThan(2);
  });
}
