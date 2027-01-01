// Dec 30: on iPhones "Delete" fell to a row of its own under the dashboard's other three buttons, and a box called "Most likely right now, in numbers" was cut.
import { expect, test } from "@playwright/test";

for (const width of [320, 390]) {
  test(`${width}px: a dashboard's four buttons stand two by two, and its box names are whole`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/dashboards");
    await page.getByRole("button", { name: "Create my first dashboard" }).click();
    await page.waitForURL(/\/dashboards\/.+/);
    const main = page.locator("main");
    const tops: number[] = [], widths = new Set<number>();
    for (const name of ["Add a box", "Edit layout", "Rename", "Delete"]) {
      const b = (await main.getByRole("button", { name, exact: true }).first().boundingBox())!;
      tops.push(Math.round(b.y)); widths.add(Math.round(b.width));
    }
    expect(tops[0]).toBe(tops[1]);
    expect(tops[2]).toBe(tops[3]);
    expect(widths.size).toBe(1);
    for (const h of await main.locator("section h2").all()) expect(await h.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 2)).toBe(true);
  });
}
