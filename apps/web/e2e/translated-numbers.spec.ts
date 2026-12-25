// A page translated by the browser: numbers and names that change in place stayed as they were (Dec 25): a bet's page switched to
// "Not Houston" went on saying "Bet Houston" and "$10 → $12.04". The page is rewritten here the way Chrome's translator does it.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });

const translate = (page: Page) => page.evaluate(() => {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), nodes: Text[] = [];
  while (walk.nextNode()) { const n = walk.currentNode as Text; if (n.textContent?.trim() && !n.parentElement?.closest("script,style,noscript,font")) nodes.push(n); }
  for (const n of nodes) { const outer = document.createElement("font"), inner = document.createElement("font"); inner.textContent = n.textContent; outer.appendChild(inner); n.parentNode!.replaceChild(outer, n); }
});
const words = async (page: Page, id: string) => (await page.getByTestId(id).innerText()).replace(/\s+/g, " ").trim();

test("Parlay: the totals follow every bet added and taken off, the same as on an untranslated page", async ({ page }) => {
  const meta = (await (await page.request.get("/api/meta")).json()).meta as { scanned_at: number };
  await page.clock.setFixedTime(new Date((meta.scanned_at + 60) * 1000));
  const add = (i: number) => page.getByTestId("parlay-bet").nth(i).getByTestId("parlay-add").click();
  const run = async (translated: boolean) => {
    await page.goto("/combos");
    await page.evaluate(() => localStorage.removeItem("me-combo-v1"));
    await page.goto("/combos");
    await expect(page.getByTestId("parlay-bet").nth(5)).toBeVisible();
    const seen: string[] = [];
    for (const [i, legs] of [[0, 1], [1, 2], [2, 3], [1, 2]] as const) {
      if (translated) await translate(page);
      await add(i);
      await expect(page.getByTestId("parlay-leg")).toHaveCount(legs);
      if (legs > 1) seen.push(`${await words(page, "parlay-totals")} ${await words(page, "parlay-stake")}`);
    }
    return seen;
  };
  const plain = await run(false);
  expect(new Set(plain).size, "the totals do change").toBe(3);
  expect(await run(true)).toEqual(plain);
});
