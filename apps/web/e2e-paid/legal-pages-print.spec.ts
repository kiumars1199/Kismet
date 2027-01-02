// Jan 2: there were no print styles. Terms or Refunds printed near-white text on white paper (browsers leave backgrounds out), with
// the bottom bar stamped over the words.
import { expect, test } from "./fixtures";

const lum = (rgb: string) => {
  const [r, g, b] = rgb.match(/\d+(\.\d+)?/g)!.slice(0, 3).map((v) => { const c = Number(v) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

for (const path of ["/terms", "/refunds"]) {
  test(`${path} on paper: dark text on white, and nothing fixed over it`, async ({ page }) => {
    await page.setViewportSize({ width: 440, height: 956 });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.emulateMedia({ media: "print" });
    const seen = await page.evaluate(() => {
      const text = [...document.querySelectorAll("main p, main li, main h1, main h2")].filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => getComputedStyle(e).color);
      const fixed = [...document.querySelectorAll("body *")].filter((e) => { const cs = getComputedStyle(e); return cs.position === "fixed" && cs.display !== "none" && (e as HTMLElement).offsetHeight > 0; }).length;
      return { text: [...new Set(text)], body: getComputedStyle(document.body).backgroundColor, fixed };
    });
    expect(seen.fixed).toBe(0);
    expect(lum(seen.body)).toBeGreaterThan(0.95);                       // white paper
    expect(seen.text.length).toBeGreaterThan(0);
    for (const c of seen.text) expect((1.05) / (lum(c) + 0.05), c).toBeGreaterThanOrEqual(4.5);   // each text colour reads on white

    await page.emulateMedia({ media: "screen" });                        // the screen is as it was: dark, with its bar
    expect(lum(await page.evaluate(() => getComputedStyle(document.body).backgroundColor))).toBeLessThan(0.05);
  });
}
