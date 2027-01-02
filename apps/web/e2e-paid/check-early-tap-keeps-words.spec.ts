// Jan 2, slow phone: Check tapped before the page's code had started. The form itself opened /check?find=lakers, and that page came with
// an empty box and nothing under it for 7 s. The words and "Looking it up…" are in the first HTML now.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("before the code starts: the words are in the box and the page says it is looking", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `early-${Date.now()}` } });
  const page = await ctx.newPage();
  await page.goto("/check?find=lakers");
  await expect(page.locator("#check-q")).toHaveValue("lakers");
  await expect(page.getByRole("status").filter({ hasText: "Looking it up…" })).toBeVisible();
  await page.goto("/check");                       // nothing asked: nothing claimed
  await expect(page.locator("#check-q")).toHaveValue("");
  await expect(page.getByText("Looking it up…")).toHaveCount(0);
  await ctx.close();
});

test("with the code: the same address ends in an answer, with the words still in the box", async ({ page }) => {
  await page.goto("/check?find=zzzzqqqq-no-such-team");
  await expect(page.locator("#check-q")).toHaveValue("zzzzqqqq-no-such-team");
  await expect(page.getByText("Looking it up…")).toHaveCount(0, { timeout: 20_000 });   // the wait ends
  await expect(page.locator("#check-q")).toHaveValue("zzzzqqqq-no-such-team");
  await expect(page.getByRole("main")).toContainText(/No open bet/);
});

test("Back onto the page: the box follows the address, not the words the page first came with", async ({ page }) => {
  await page.goto("/check?find=zzzzqqqq-no-such-team");
  const box = page.locator("#check-q");
  await expect(page.getByRole("main")).toContainText(/No open bet/, { timeout: 20_000 });
  await box.fill("nba");
  await expect(page).toHaveURL(/find=nba/, { timeout: 15_000 });   // the address moved on with the words
  await page.getByRole("link", { name: "Pricing" }).first().click();
  await expect(page).toHaveURL(/\/pricing/);
  await page.goBack();
  await expect(page).toHaveURL(/find=nba/);
  await expect(box).toHaveValue("nba", { timeout: 15_000 });
  await page.waitForTimeout(1_500);                                  // and it stays: nothing searches the old words again
  await expect(box).toHaveValue("nba");
  await expect(page).toHaveURL(/find=nba/);
});
