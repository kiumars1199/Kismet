// Marc, Dec 24: "When I want to build a parlay, I can't search. I can just add from the givens. And I have to scroll down to check a parlay."
import { expect, test } from "@playwright/test";

test("search a team, add it, and the parlay stays in view; the checkers are big and on the first screen", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const { meta } = await (await page.request.get("/api/meta")).json();
  await page.clock.setFixedTime(new Date((meta.scanned_at + 60) * 1000));
  await page.goto("/combos");
  await expect(page.getByTestId("parlay-checks").getByRole("link", { name: "Check a parlay" })).toBeInViewport();
  const cards = page.getByTestId("parlay-bet");
  await expect(cards.first()).toBeVisible();
  const words = (await cards.nth(3).locator("h3").innerText()).split(/\s+/).filter((w) => /^[A-Z][a-z]{4,}$/.test(w));
  const box = page.getByRole("searchbox", { name: "Search a team or game to add" });
  await box.fill(words[0]!);
  const found = page.getByTestId("parlay-found");
  await expect(found.first()).toBeVisible();
  await expect(cards.first()).toBeHidden();
  await found.first().getByTestId("parlay-add").click();
  await expect(found.first().getByTestId("parlay-add")).toHaveAttribute("aria-pressed", "true");
  const bar = page.getByTestId("parlay-bar");
  await expect(bar).toContainText("Your parlay · 1 bet");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/ps-found.png` });
  await box.fill("zzzzzz");
  await expect(page.getByTestId("parlay-no-match")).toBeVisible();
  await bar.click();   // back to the parlay: the search is cleared
  await expect(page.getByTestId("parlay-leg")).toHaveCount(1);
  await expect(cards.first()).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/ps-home.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
