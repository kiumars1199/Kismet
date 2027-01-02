// After the day's free check is used, the empty Check a bet page went back to "Free plan: 1 check a day", and a search listed bets as if
// one could still be checked (Dec 28). The page now remembers, for the rest of the day, what the last check said.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("signed out: after the free check, the empty page and a search say 0 checks left today", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `used-${Date.now()}` });
  await page.goto("/check");
  const line = page.getByTestId("check-free-line");
  await expect(line).toContainText("Free plan: 1 check a day");
  const top = (await page.locator("#check-q").boundingBox())!.y;

  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await expect(line).toContainText("Free plan: 0 checks left today");

  await page.goto("/check");
  await expect(line).toContainText("Free plan: 0 checks left today");
  await expect(line.getByRole("link", { name: "Unlimited with Pro" })).toBeVisible();
  expect((await page.locator("#check-q").boundingBox())!.y, "nothing moved").toBe(top);
  await page.goto("/check?find=nfl");
  await expect(page.getByTestId("check-hits")).toBeVisible({ timeout: 30_000 });
  await expect(line).toContainText("Free plan: 0 checks left today");
});

test("another day, or another person in this browser: the general line again", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `used2-${Date.now()}` });
  await page.goto("/check");
  await page.evaluate(() => localStorage.setItem("kismet:checks-left", "2020-01-01|out|0"));
  await page.reload();
  await expect(page.getByTestId("check-free-line")).toContainText("Free plan: 1 check a day");
  await page.evaluate(() => localStorage.setItem("kismet:checks-left", `${new Date().toISOString().slice(0, 10)}|someone-else|0`));
  await page.reload();
  await expect(page.getByTestId("check-free-line")).toContainText("Free plan: 1 check a day");
});
