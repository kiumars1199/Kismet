// Dec 25: a bet opened from an old alert or link, after it left the list, said "Check your connection and try again".
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });

test("a bet that has left the list says so, and leads on", async ({ page }) => {
  await page.goto("/?m=999999999");
  await expect(page.getByText("This bet is no longer on Kismet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await page.getByRole("link", { name: "See today's bets" }).tap();
  await expect(page).not.toHaveURL(/m=/);
  await expect(page.getByText("This bet is no longer on Kismet.")).toBeHidden();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
});

test("a bet that didn't load still offers another try", async ({ page }) => {
  let broken = true;
  await page.route("**/api/markets/6417673*", (r) => (broken ? r.fulfill({ status: 500, body: "{}" }) : r.continue()));
  await page.goto("/?m=6417673");
  await expect(page.getByText("Couldn't load this bet.")).toBeVisible();
  broken = false;
  await page.getByRole("button", { name: "Try again" }).tap();
  await expect(page.getByText("Couldn't load this bet.")).toBeHidden();
  await expect(page.getByText("Chance to win").first()).toBeVisible();
});
