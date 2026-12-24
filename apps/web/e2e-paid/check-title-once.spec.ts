// Check a bet's result card (Dec 24): the event's name sat right above the same words in the title.
import { expect, test } from "./fixtures";

// Free has one check a day per device: each test is its own device
test.beforeEach(async ({ page }) => { await page.context().setExtraHTTPHeaders({ "x-e2e-device": `t-${Date.now()}-${Math.random().toString(36).slice(2)}` }); });

test("440 px: a game whose event is its title shows the name once; the verdict stays on the right", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/check?m=6417673&side=1");
  const card = page.getByTestId("check-verdict-card");
  await expect(card.getByRole("heading", { name: "Colts vs. Texans" })).toBeVisible({ timeout: 30_000 });
  await expect(card.getByTestId("check-event")).toHaveText("");
  expect(await card.getByText("Colts vs. Texans", { exact: true }).count()).toBe(1);
  const pill = (await card.getByTestId("check-verdict").boundingBox())!, box = (await card.boundingBox())!;
  expect(box.x + box.width - (pill.x + pill.width), "space right of the verdict").toBeLessThan(30);
});

test("a title that starts with the event's name: no event line either", async ({ page }) => {
  await page.goto("/check?m=7077573&side=0");
  const card = page.getByTestId("check-verdict-card");
  await expect(card.getByRole("heading", { name: "Miami (OH) vs. Kent State: 1H Moneyline" })).toBeVisible({ timeout: 30_000 });
  await expect(card.getByTestId("check-event")).toHaveText("");
});
