// Jan 1: Filters, "Which side" changed the address and nothing else, on Today and on All bets: its name in the link was the one an opened bet uses.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("Today, Which side: the list and the payout counts follow it, also when the page is loaded again", async ({ page }) => {
  await page.goto("/?ven=kalshi");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /^Filters/ }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  const asked = page.waitForResponse((r) => r.url().includes("/api/flags") && r.url().includes("sd=underdog"));
  await sheet.getByLabel("Which side").selectOption("underdog");
  const rows = ((await (await asked).json()) as { rows: { market: { sides: { mid: number }[] }; side: { side_index: number } }[] }).rows;
  for (const r of rows) expect(r.market.sides[r.side.side_index]!.mid).toBeLessThanOrEqual(0.5);
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(page).toHaveURL(/sd=underdog/);
  const tab = page.getByRole("tab", { selected: true });
  const said = await tab.innerText();
  await page.reload();
  await expect(page.getByText("Side: underdog")).toBeVisible();
  await expect.poll(() => page.getByRole("tab", { selected: true }).innerText()).toBe(said);
});

test("All bets: a side in the link is asked for, and an older link's too", async ({ page }) => {
  for (const key of ["sd", "side"]) {
    const asked = page.waitForRequest((r) => /\/api\/markets\?/.test(r.url()) && r.url().includes("sd=no"));
    await page.goto(`/markets?ven=polymarket&${key}=no`);
    await page.getByRole("button", { name: "Next" }).click();
    await asked;
  }
});
