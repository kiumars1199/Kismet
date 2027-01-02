// Pricing on a phone (Dec 27): at the very bottom, the fixed "Start Pro trial" bar sat over the footer's last rows (Terms, Privacy,
// Refunds, Contact; on a 320 px phone Results and Status too), and no scrolling could bring them out from under it. The bar now
// steps aside once the footer is on screen, and is back when the page is scrolled up.
import { expect, test } from "./fixtures";

for (const [w, h] of [[440, 956], [375, 667], [320, 568]] as const) {
  test(`${w}x${h}: at the bottom of Pricing every footer link can be tapped, and the bar is back higher up`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/pricing");
    await page.getByRole("heading", { name: "Compare plans" }).scrollIntoViewIfNeeded();
    const bar = page.getByTestId("plans-sticky");
    await expect(bar).toBeVisible();   // mid-page: the bar is there

    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect(bar).toHaveCount(0);
    // every footer link is the top thing at its own middle: nothing lies over it
    const covered = await page.evaluate(() => [...document.querySelectorAll("footer a")].filter((a) => {
      const r = a.getBoundingClientRect();
      if (!r.width || r.bottom < 0 || r.top > innerHeight) return false;   // above the screen: reachable by scrolling
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !(top && (top === a || a.contains(top)));
    }).map((a) => a.textContent));
    expect(covered, "footer links under something at full scroll").toEqual([]);
    for (const name of ["Terms", "Privacy", "Refunds", "Contact"]) await expect(page.locator("footer").getByRole("link", { name, exact: true })).toBeInViewport();

    await page.getByRole("heading", { name: "Compare plans" }).scrollIntoViewIfNeeded();
    await expect(bar).toBeVisible();
  });
}
