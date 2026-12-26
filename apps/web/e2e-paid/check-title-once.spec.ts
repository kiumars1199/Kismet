// Check a bet's result card (Dec 24): the event's name sat right above the same words in the title.
import { expect, test } from "./fixtures";

// Free has one check a day per device: each test is its own device
test.beforeEach(async ({ page }) => { await page.context().setExtraHTTPHeaders({ "x-e2e-device": `t-${Date.now()}-${Math.random().toString(36).slice(2)}` }); });

test("440 px: a game whose event is its title shows the name once; the verdict stays on the right", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/check?m=6417673&side=1");
  const card = page.getByTestId("check-verdict-card");
  await expect(card.getByRole("heading", { name: /^(Colts to beat Texans|Texans to beat Colts)$/ })).toBeVisible({ timeout: 30_000 });
  await expect(card.getByTestId("check-event")).toHaveText("");
  expect(await card.getByText("Colts vs. Texans").count()).toBe(0);   // the title names both teams ("Texans to beat Colts", Dec 24)
  const pill = (await card.getByTestId("check-verdict").boundingBox())!, box = (await card.boundingBox())!;
  expect(box.x + box.width - (pill.x + pill.width), "space right of the verdict").toBeLessThan(30);
});

test("a title that names both teams its own way: no event line either", async ({ page }) => {
  await page.goto("/check?m=7077573&side=0");
  const card = page.getByTestId("check-verdict-card");
  await expect(card.getByRole("heading", { name: "Miami (OH) to win the 1st half (vs Kent State)" })).toBeVisible({ timeout: 30_000 });
  await expect(card.getByTestId("check-event")).toHaveText("");
});
