// Dec 24: with app/error.tsx, a page whose error file came last was drawn twice (React error 418): slower, and typed text was lost.
import { expect, test } from "@playwright/test";

for (const path of ["/", "/results", "/about"]) test(`${path}: scripts that arrive late, the last one very late, don't make React draw the page again`, async ({ browser, baseURL }) => {
  const html = await (await fetch(baseURL + path)).text();
  const files = [...new Set([...html.matchAll(/\/_next\/static\/chunks\/([^"\\]+?\.js)/g)].map((m) => m[1]!))];
  expect(files.length).toBeGreaterThan(4);
  expect(files.filter((f) => /^app\/error-/.test(f)), "no file of its own for the error screen").toEqual([]);
  for (const late of files.filter((f) => f.startsWith("app/") && !f.includes("global-error"))) {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(/_next\/static\/chunks/, async (r) => { if (decodeURI(r.request().url()).includes(decodeURI(late))) await new Promise((ok) => setTimeout(ok, 400)); await r.continue().catch(() => {}); });
    await page.goto(path);
    await page.waitForLoadState("networkidle").catch(() => {});
    expect(errors, late).toEqual([]);
    await page.close();
  }
});
