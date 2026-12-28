// Sign up and Log in on a slow phone (Dec 28): the line about what you get was drawn under the heading, then thrown 200 px down when the form
// arrived. A page is drawn as it comes in, so what is last on a phone must be last in the page.
import { expect, test } from "./fixtures";

for (const at of ["/signup", "/login"]) {
  test(`${at}: nothing moves while the page comes in on a slow phone`, async ({ browser }) => {
    test.setTimeout(120_000);
    for (const viewport of [{ width: 440, height: 956 }, { width: 375, height: 667 }]) {
      const ctx = await browser.newContext({ viewport, hasTouch: true, baseURL: test.info().project.use.baseURL });
      const page = await ctx.newPage();
      const phone = await ctx.newCDPSession(page);
      await phone.send("Emulation.setCPUThrottlingRate", { rate: 8 });
      await page.addInitScript(() => {
        const w = window as unknown as { moved: string[] };
        w.moved = [];
        // up or down, not sideways: the Google button's icon can be drawn a frame before the words beside it, and then makes room for them
        type Shift = { sources: { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] };
        new PerformanceObserver((l) => {
          for (const e of l.getEntries() as unknown as Shift[]) for (const { node, previousRect: was, currentRect: is } of e.sources)
            if (node?.parentElement?.closest("main") && Math.abs(is.y - was.y) >= 1) w.moved.push(`${node.nodeName} "${node.textContent?.slice(0, 60)}" ${Math.round(was.y)} -> ${Math.round(is.y)}`);
        })
          .observe({ type: "layout-shift", buffered: true });
      });
      await page.goto(at);
      await expect(page.getByTestId("early-send")).toHaveCount(0, { timeout: 60_000 });
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => (window as unknown as { moved: string[] }).moved), `${viewport.width}px`).toEqual([]);
      const line = (await page.getByTestId("auth-lede-phone").boundingBox())!, button = (await page.getByRole("tabpanel").getByRole("button", { name: at === "/signup" ? "Create account" : "Log in", exact: true }).boundingBox())!;
      expect(line.y, "the line is under the form").toBeGreaterThan(button.y);
      await expect(page.getByTestId("auth-lede")).toBeHidden();
      await ctx.close();
    }
  });
}

test("on a desktop the line is under the heading, once", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/signup");
  const line = (await page.getByTestId("auth-lede").boundingBox())!, box = (await page.getByRole("checkbox").first().boundingBox())!;
  expect(line.y).toBeLessThan(box.y);
  await expect(page.getByTestId("auth-lede-phone")).toBeHidden();
});
