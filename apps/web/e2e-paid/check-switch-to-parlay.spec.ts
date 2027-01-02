// Check a bet (Marc, Dec 24): the way to the parlay checker was small writing, a 14px text link. It is a switch the width of the page now.
import { expect, test } from "./fixtures";

for (const [width, height] of [[440, 956], [320, 640]] as const) {
  test(`${width}px: a full-width switch shows where you are and opens the parlay checker`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/check");
    const nav = page.getByTestId("check-switch");
    await expect(nav.locator("[aria-current=page]")).toHaveText("One bet");
    const link = nav.getByRole("link", { name: "Check a parlay" });
    await expect(link).toHaveText("Parlay");
    const box = (await link.boundingBox())!;
    // from the page's own top: a site-wide notice another test puts up for a moment can be on one of the two pages and not the other
    const top = async () => (await page.locator("main").boundingBox())!.y;
    const from = box.y - (await top());
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(width * 0.4);                       // half the page, not a few words
    expect(parseFloat(await link.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(15);
    await expect(page.getByRole("button", { name: "Check", exact: true })).toBeInViewport();   // the page's own button is still on the first screen
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(async () => {
      if (!/\/check\/combo/.test(page.url())) await link.click({ timeout: 3_000 });
      await expect(page).toHaveURL(/\/check\/combo$/, { timeout: 8_000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByRole("heading", { name: "Parlay checker" })).toBeVisible();

    // The parlay checker has the same switch (it was gone there, and nothing in the page led back): it shows Parlay, and One bet returns.
    const there = page.getByTestId("check-switch");
    await expect(there.locator("[aria-current=page]")).toHaveText("Parlay");
    const back = there.getByRole("link", { name: "Check one bet" });   // the name holds the words on screen
    await expect(back).toHaveText("One bet");
    const b = (await back.boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.width).toBeGreaterThanOrEqual(width * 0.4);
    expect(Math.abs(b.y - (await top()) - from), "the switch sits at about the same height on both pages").toBeLessThanOrEqual(40);
    await expect(page.getByRole("button", { name: "Add", exact: true })).toBeInViewport();   // the parlay page's own button is still on the first screen
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(async () => {
      if (!/\/check$/.test(page.url())) await back.click({ timeout: 3_000 });
      await expect(page).toHaveURL(/\/check$/, { timeout: 8_000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByRole("heading", { name: "Check a bet", level: 1 })).toBeVisible();
    await expect(page.getByTestId("check-switch").locator("[aria-current=page]")).toHaveText("One bet");
  });
}

// Dec 28 (visual review): the page you were on was a dim pill and the other one was in the accent colour, so the wrong one looked selected.
test("the switch marks the page you are on with the accent, and the other one is plain", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  for (const [path, here, there] of [["/check", "One bet", "Parlay"], ["/check/combo", "Parlay", "One bet"]] as const) {
    await page.goto(path);
    const nav = page.getByTestId("check-switch");
    const on = nav.locator('[aria-current="page"]');
    await expect(on).toHaveText(here);
    const other = nav.getByRole("link");
    await expect(other).toContainText(there);
    const look = async (l: typeof on) => l.evaluate((el) => { const c = getComputedStyle(el); return { color: c.color, border: c.borderTopColor, bg: c.backgroundColor }; });
    const a = await look(on), b = await look(other);
    expect(a.color, "the accent is on the current one").not.toBe(b.color);
    expect(a.border).toBe(a.color);                      // outlined in the same accent
    expect(a.bg).not.toBe("rgba(0, 0, 0, 0)");
    expect(b.bg).toBe("rgba(0, 0, 0, 0)");
    const accent = await page.evaluate(() => { const d = document.createElement("div"); d.className = "text-accent"; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
    expect(a.color).toBe(accent);
    expect(b.color).not.toBe(accent);
  }
});
