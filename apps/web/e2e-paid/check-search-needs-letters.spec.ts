// Check a bet (Dec 24): "🏀🏀🏀" came back with four unrelated bets, and a search that was too long kept the last search's rows.
import { expect, test } from "./fixtures";

test("signed out at 440 px: emoji only says what to type; too long says so and clears the rows before it", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/check");
  const box = page.getByLabel("Bet link or words"), go = page.getByRole("button", { name: "Check", exact: true });
  const rows = page.getByTestId("check-hits").locator("li");
  await expect(async () => {
    await box.fill("colts");
    await go.click();
    await expect(rows.first()).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });

  await box.fill("🏀🏀🏀");
  await go.click();
  await expect(page.getByText("Type a team or a topic, at least 2 letters.")).toBeVisible();
  await expect(rows).toHaveCount(0);

  await box.fill("colts");
  await go.click();
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
  await box.fill("colts ".repeat(30));
  await go.click();
  await expect(page.getByText("That's too long to search. Type a team or a topic.")).toBeVisible();
  await expect(rows).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});

test("the search route refuses a search with no letters or digits", async ({ request }) => {
  expect((await request.get(`/api/check/search?q=${encodeURIComponent("🏀🏀🏀")}&kalshi=1`)).status()).toBe(400);
  expect((await request.get("/api/check/search?q=...&kalshi=first")).status()).toBe(400);
  expect((await request.get("/api/check/search?q=colts&kalshi=1")).status()).toBe(200);
});

test("only filler words (the, who will win): no rows, and the page says nothing matches", async ({ page, request }) => {
  for (const q of ["the", "who will win", "vs"]) {
    const r = await request.get(`/api/check/search?q=${encodeURIComponent(q)}&kalshi=1`);
    expect(r.status()).toBe(200);
    expect((await r.json()).markets, q).toEqual([]);
  }
  expect(((await (await request.get("/api/check/search?q=will%20the%20colts%20win&kalshi=1")).json()).markets as unknown[]).length, "the filler words around a team still find it").toBeGreaterThan(0);

  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/check");
  await expect(async () => {
    await page.getByLabel("Bet link or words").fill("who will win");
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.getByText("No open bets match those words. Try a team or a topic.")).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await expect(page.getByTestId("check-hits").locator("li")).toHaveCount(0);
});
