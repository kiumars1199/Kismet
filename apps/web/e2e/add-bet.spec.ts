// My bets, "Add a bet" (Dec 24): a bet found by search, and a parlay typed in, on a phone.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });

test("find a bet by a team, say what you bet, and it's in My bets with its own page", async ({ page }) => {
  await page.route("**/api/settle", (r) => r.fulfill({ json: {} }));
  await page.goto("/bets");
  await page.getByTestId("add-bet").click();
  const dialog = page.getByRole("dialog", { name: "Add a bet" });
  await dialog.getByRole("searchbox").fill("denmark");
  const hit = dialog.getByTestId("add-bet-hit").filter({ hasText: "Polymarket" }).first();
  const side = (await hit.locator("span").last().innerText()).split(" · pays")[0]!;
  await hit.click();
  await expect(dialog).toContainText(side);   // which side it is stays on screen
  await dialog.getByLabel("How much you bet, in dollars").fill("20");
  const back = dialog.getByLabel("What you get back if it wins, in dollars");
  expect(Number(await back.inputValue())).toBeGreaterThan(20);   // filled in from today's payout; theirs to change
  await back.fill("30");
  await dialog.getByLabel("How much you bet, in dollars").fill("25");   // the amount corrected afterwards: the payout they typed stays (Dec 25)
  await expect(back).toHaveValue("30");
  await dialog.getByLabel("How much you bet, in dollars").fill("20");
  await expect(dialog).toContainText("1.50x");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const bet = page.getByTestId("mybets-open").getByTestId("my-bet");
  await expect(bet).toContainText("pays 1.50x");
  await expect(bet).toContainText("$20 → $30.00");
  await expect(bet.getByRole("link").first()).toHaveAttribute("href", /^\/m\//);
});

test("a parlay is typed in: no chance claimed, no page, and marked won by hand", async ({ page }) => {
  const asked: string[] = [];
  await page.route("**/api/settle", (r) => { asked.push(r.request().postData() ?? ""); return r.fulfill({ json: {} }); });
  await page.goto("/bets");
  await page.getByTestId("add-bet").click();
  const dialog = page.getByRole("dialog", { name: "Add a bet" });
  await dialog.getByRole("button", { name: "It's a parlay, or I can't find it" }).click();
  await dialog.getByLabel("What did you bet on?").fill("Lakers and Celtics to win");
  await dialog.getByLabel("How much you bet, in dollars").fill("10");
  const back = dialog.getByLabel("What you get back if it wins, in dollars");
  await back.fill("5");
  await expect(dialog).toContainText("What you get if it wins should be more than you bet.");
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
  await back.fill("42");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const bet = page.getByTestId("my-bet");
  await expect(bet.getByRole("heading")).toHaveText("Lakers and Celtics to win");
  await expect(bet).toContainText("pays 4.20x");
  await expect(bet).toContainText("$10 → $42.00");
  await expect(bet).not.toContainText("chance");
  await expect(bet.getByRole("link")).toHaveCount(0);
  await expect(page.getByTestId("open-summary")).toHaveText("You bet $10.00");
  await bet.getByRole("button", { name: /^Edit/ }).click();
  await expect(page.getByRole("dialog", { name: "Edit bet" }).getByLabel("What you get back if it wins, in dollars")).toHaveValue("42");
  await page.getByRole("dialog", { name: /Edit bet/ }).getByLabel("Note").fill("For the Christmas game");
  await page.getByRole("dialog", { name: /Edit bet/ }).getByRole("button", { name: "Save" }).click();
  await expect(bet.getByTestId("bet-note")).toHaveText("For the Christmas game");
  await bet.getByRole("button", { name: /^It won/ }).click();   // "Did it win?" Yes: one tap
  await expect(page.getByTestId("did-it-win")).toHaveCount(0);
  await expect(page.getByTestId("settled-summary")).toContainText("+$32.00");
  expect(asked.join()).not.toContain("own-");
});
