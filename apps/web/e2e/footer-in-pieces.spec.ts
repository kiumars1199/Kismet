// Dec 31: a page's HTML that arrived cut in the middle of the footer drew half a footer at the bottom edge, which jumped up when the rest came
// (/state at 390: 0.13 to 0.19, once in 72 loads). Here a small server in between always cuts it there.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

test("a footer that arrives in two pieces doesn't jump", async ({ page, baseURL }) => {
  const server = createServer((req, res) => void (async () => {
    const r = await fetch(baseURL + req.url!, { headers: { accept: req.headers.accept ?? "*/*" } });
    const body = Buffer.from(await r.arrayBuffer()), type = r.headers.get("content-type") ?? "";
    res.writeHead(r.status, { "content-type": type });
    const cut = type.includes("text/html") ? body.indexOf('aria-label="More"') : -1;
    if (cut < 0) return void res.end(body);
    const at = body.indexOf("</a>", cut) + 4;   // after the first of the footer's links
    res.write(body.subarray(0, at));
    setTimeout(() => res.end(body.subarray(at)), 1_500);
  })().catch(() => res.destroy()));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number; __moved: string[] };
      w.__cls = 0; w.__moved = [];
      type Shift = { value: number; startTime: number; sources?: { node?: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] };
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as unknown as Shift[]) {
          w.__cls += e.value;
          // what moved, for the failure message (Jan 2: it failed on CI only, with nothing to say where)
          w.__moved.push(`${e.value.toFixed(4)} at ${Math.round(e.startTime)} ms: ` + (e.sources ?? []).map((x) => {
            const el = x.node instanceof Element ? x.node : x.node?.parentElement;
            return `<${el?.tagName.toLowerCase() ?? "?"}${el?.getAttribute("data-testid") ? ` ${el.getAttribute("data-testid")}` : ""}> "${(el?.textContent ?? "").trim().slice(0, 40)}" y ${Math.round(x.previousRect.y)}→${Math.round(x.currentRect.y)} h ${Math.round(x.previousRect.height)}→${Math.round(x.currentRect.height)}`;
          }).join("; "));
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    const open = page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/state`);
    await expect(page.getByRole("heading", { name: "Your state" })).toBeVisible();   // the first piece is drawn
    await page.waitForTimeout(500);
    await open;
    await expect(page.getByTestId("disclaimer")).toBeVisible();
    await page.waitForTimeout(500);
    const moved = await page.evaluate(() => (window as unknown as { __moved: string[] }).__moved.join(" | "));
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls), `what moved: ${moved || "nothing"}`).toBeLessThan(0.02);
  } finally { server.closeAllConnections(); server.close(); }
});
