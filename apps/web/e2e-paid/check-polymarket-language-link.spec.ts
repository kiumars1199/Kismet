// Check a bet, a Polymarket link copied from one of its pages in another language (polymarket.com/es/event/…, Dec 27). It was refused with
// "That Polymarket link doesn't go to a bet"; it is the same bet as the plain link.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `poly-lang-${Date.now()}` } });

test("a link with a language in front shows the same result as the plain link", async ({ page }) => {
  test.setTimeout(120_000);
  const check = async (link: string) => {
    await page.goto("/check");
    const box = page.locator("#check-q");
    await expect(async () => { await box.fill(link); await page.getByRole("button", { name: "Check", exact: true }).click(); await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 8_000 }); }).toPass({ timeout: 60_000 });
    await expect(page.getByTestId("check-problem")).toHaveCount(0);
    return { pays: await page.getByTestId("chk-mult").innerText(), address: new URL(page.url()).search };
  };
  const plain = await check("https://polymarket.com/event/nfl-ind-hou-2026-11-20");
  // the same bet and side: free again on Free's one check a day
  expect(await check("https://polymarket.com/es/event/nfl-ind-hou-2026-11-20")).toEqual(plain);
  expect(await check("polymarket.com/zh/event/nfl-ind-hou-2026-11-20?tid=17")).toEqual(plain);
});
