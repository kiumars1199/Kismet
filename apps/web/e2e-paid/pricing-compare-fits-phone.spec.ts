// Pricing's Compare plans table on a phone (Dec 24). It was 620 px wide inside a 400 px box: Premium's column was off-screen and Pro's
// was cut in half, with nothing saying the table moved sideways. It now fits the screen.
import { expect, test } from "./fixtures";

for (const width of [360, 390, 440]) {
  test(`${width} px: all four columns of Compare plans are on screen, and no word is cut`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/pricing");
    const box = page.getByRole("region", { name: "Compare plans table" });
    await box.scrollIntoViewIfNeeded();
    // each column sits between the screen's two edges (the table is taller than the screen, so not "fully in view")
    for (const head of ["Feature", "Free", /^Pro · \$/, /^Premium · \$/]) {
      const at = (await box.getByRole("columnheader", { name: head }).boundingBox())!;
      expect(at.x, `${head}: left edge`).toBeGreaterThanOrEqual(0);
      expect(at.x + at.width, `${head}: right edge`).toBeLessThanOrEqual(width);
      expect(at.width, `${head}: width`).toBeGreaterThan(60);
    }

    const seen = await box.evaluate((el) => {
      const cells = [...el.querySelectorAll<HTMLElement>("th,td")];
      const cv = document.createElement("canvas").getContext("2d")!;
      const cut: string[] = [];
      for (const c of cells) {
        const cs = getComputedStyle(c);
        cv.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const room = c.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        for (const word of c.innerText.split(/[\s-]+/)) if (cv.measureText(word).width > room + 0.5) cut.push(word);
      }
      return {
        sideways: el.scrollWidth - el.clientWidth,
        right: Math.max(...cells.map((c) => c.getBoundingClientRect().right)) - el.getBoundingClientRect().right,
        cut,
        smallest: Math.min(...cells.map((c) => parseFloat(getComputedStyle(c).fontSize))),
        page: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(seen.sideways, "the table does not scroll sideways").toBeLessThanOrEqual(0);
    expect(seen.right, "the last column ends inside the box").toBeLessThanOrEqual(1);
    expect(seen.cut, "words too long for their cell").toEqual([]);
    expect(seen.smallest, "smallest text in the table, px").toBeGreaterThanOrEqual(11);
    expect(seen.page, "the page itself does not scroll sideways").toBeLessThanOrEqual(0);
  });
}

test("a wide screen keeps the roomy table", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/pricing");
  const cell = page.getByRole("region", { name: "Compare plans table" }).getByRole("cell").first();
  expect(await cell.evaluate((c) => getComputedStyle(c).fontSize)).toBe("14px");
  expect(await cell.evaluate((c) => getComputedStyle(c).paddingLeft)).toBe("16px");
});
