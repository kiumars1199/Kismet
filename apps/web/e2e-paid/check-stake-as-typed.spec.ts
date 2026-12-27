// Check a bet, a stake with cents (Dec 27). "$10.50" read "A $11 bet brings back $15.88 if it wins": the stake was shown rounded to the
// dollar while the payout was worked out from what was typed, so the two numbers did not go together. The stake reads as typed.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `stake-typed-${Date.now()}` } });

test("the sentence names the stake that was typed, and the payout is that stake times what the bet pays", async ({ page }) => {
  await page.goto("/check");
  const box = page.locator("#check-q");
  await expect(async () => { await box.fill("chicago"); await box.press("Enter"); await expect(page.locator("main button", { hasText: "Polymarket" }).first()).toBeVisible({ timeout: 5_000 }); }).toPass({ timeout: 60_000 });
  await page.locator("main button", { hasText: "Polymarket" }).first().click();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const pays = Number((await page.getByTestId("chk-mult").innerText()).replace("x", ""));
  const stake = page.getByLabel(/Stake/).first();
  const line = page.getByText(/bet brings back/);

  for (const [typed, shown] of [["10.50", "$10.50"], ["25", "$25"], ["2.5", "$2.50"], ["1234.5", "$1,234.50"]] as const) {
    await stake.fill(typed);
    await expect(line).toContainText(`A ${shown} bet brings back $`);
    const back = Number((await line.innerText()).match(/brings back \$([\d,.]+)/)![1]!.replace(/,/g, ""));
    expect(Math.abs(back / Number(typed) - pays), `${typed}: ${back} back`).toBeLessThan(0.011);   // the same payout the card shows, to its two decimals
  }
});
