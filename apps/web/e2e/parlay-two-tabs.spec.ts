// Dec 28: a bet added to the parlay in a second tab was missing in the first, and the next bet added in the first put it out of the parlay.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("two tabs hold one parlay", async ({ page, context }) => {
  const add = (p: typeof page) => p.locator("main").getByTestId("parlay-add").and(p.locator('[aria-pressed="false"]')).first().click();
  const says = (p: typeof page, n: string) => expect(p.getByText(new RegExp(`Your parlay · ${n}`)).first()).toBeVisible();
  const second = await context.newPage();
  for (const p of [page, second]) {
    await p.clock.setFixedTime(1_794_873_437_000);   // the sample bets' own time
    await p.goto("/combos");
    await expect(p.locator("main").getByTestId("parlay-add").first()).toBeVisible();
  }
  await add(second);
  await says(second, "1 bet");
  await says(page, "1 bet");
  await add(page);
  await says(page, "2 bets");
  await says(second, "2 bets");
  await page.getByRole("button", { name: /^Remove / }).first().click();
  await says(page, "1 bet");
  await says(second, "1 bet");
});
