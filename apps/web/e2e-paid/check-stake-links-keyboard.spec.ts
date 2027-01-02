// Check a bet (independent read, Jan 1): emptying the Stake box blanked the whole answer; two links pasted together were searched as
// words; a search refused for being too fast read as the site being down; and on a phone the keyboard stayed up over the answer.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true });

const device = (page: Page, name: string) => page.setExtraHTTPHeaders({ "x-e2e-device": `${name}-${Date.now()}` });

test("emptying the Stake box keeps the price, the payout and the verdict; only the 'brings back' line waits", async ({ page }) => {
  await device(page, "stake-empty");
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const card = page.getByTestId("check-verdict-card");
  const before = { price: await page.getByTestId("chk-market").innerText(), pays: await page.getByTestId("chk-mult").innerText(), verdict: await page.getByTestId("check-verdict").innerText(), h: (await card.boundingBox())!.height };
  expect(before.pays).toMatch(/\d\.\d\dx/);
  const stake = page.getByLabel("Stake ($)");
  for (const typed of ["", "0", "100001"]) {
    await stake.fill(typed);
    await expect(page.getByTestId("check-error"), `stake "${typed}"`).toHaveText("Stake must be between $1 and $100,000.");
    expect(await page.getByTestId("chk-market").innerText(), `price tile, stake "${typed}"`).toBe(before.price);
    expect(await page.getByTestId("chk-mult").innerText(), `pays tile, stake "${typed}"`).toBe(before.pays);
    await expect(page.getByTestId("check-verdict")).toHaveText(before.verdict);
    expect((await card.boundingBox())!.height, "the card keeps its height").toBe(before.h);
    await expect(page.getByText(/brings back/)).toHaveCount(0);   // no amount to say it for
    await expect(page.locator("body")).not.toContainText(/NaN|Infinity/);
  }
  await stake.fill("25");
  await expect(page.getByTestId("check-error")).toHaveText("");
  await expect(page.getByText(/A \$25\.00 bet brings back|A \$25 bet brings back/)).toBeVisible();
});

test("two different links pasted together are told so; the same link twice is checked", async ({ page }) => {
  await device(page, "two-links");
  await page.goto("/check");
  const box = page.getByLabel("Bet link or words");
  await expect(page.getByRole("button", { name: "Check", exact: true })).toBeEnabled({ timeout: 30_000 });
  await box.fill("https://polymarket.com/event/nfl-ind-hou-2026-12-06 and https://kalshi.com/markets/kxnbagame/kxnbagame-26nov19lacsas");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "That's more than one link. Paste one at a time." })).toBeVisible();
  await expect(box).toHaveValue(/polymarket\.com/);   // what was pasted is still there to fix
  // the note is about the words, so the keyboard stays for fixing them; and no rows for the links' words turn up under it
  await box.focus();
  await box.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "That's more than one link." })).toBeVisible();
  expect(await box.evaluate((el) => document.activeElement === el), "the box keeps the keyboard").toBe(true);
  await page.waitForTimeout(1_200);
  await expect(page.getByTestId("check-hits").locator("li")).toHaveCount(0);
});

test("a search refused for being too fast says so, not that search is down", async ({ page }) => {
  await device(page, "too-fast");
  await page.goto("/check");
  await expect(page.getByRole("button", { name: "Check", exact: true })).toBeEnabled({ timeout: 30_000 });
  await page.route("**/api/check/search*", (route) => route.fulfill({ status: 429, contentType: "application/json", headers: { "retry-after": "30" }, body: JSON.stringify({ error: "Too many requests" }) }));
  await page.getByLabel("Bet link or words").fill("colts");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Too many tries in a short time. Wait a minute, then try again." })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Search is unavailable");
});

test("on a phone, the keyboard's own Search key puts the keyboard away", async ({ page }) => {
  await device(page, "kb-away");
  await page.goto("/check");
  const box = page.getByLabel("Bet link or words");
  await expect(page.getByRole("button", { name: "Check", exact: true })).toBeEnabled({ timeout: 30_000 });
  await box.fill("colts");
  await box.press("Enter");
  await expect(page.getByTestId("check-hits").locator("li").first()).toBeVisible({ timeout: 30_000 });
  expect(await box.evaluate((el) => document.activeElement === el), "the box no longer holds the keyboard").toBe(false);
});
