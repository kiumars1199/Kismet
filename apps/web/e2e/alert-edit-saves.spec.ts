// Dec 29: an alert on a saved view that was deleted since could be opened, changed and "saved", and Save did nothing at all. It keeps its own copy of the
// view's filters. And an alert opened from a bet, switched to "A new bet shows up", showed the first list as picked while Create stayed grey.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });
interface Rule { id: string; name: string; kind: string; threshold: number | null; query: Record<string, unknown> | null }
const rules = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("me:v1:alert_rules") ?? "[]") as Rule[]);

for (const view of ["deleted-view", "current"]) test(`an alert whose list is gone (${view}) still saves, with its own filters`, async ({ page }) => {
  await page.goto("/alerts");
  await page.waitForLoadState("networkidle");
  await page.evaluate((v) => localStorage.setItem("me:v1:alert_rules", JSON.stringify([{
    id: "a", created_at: new Date().toISOString(), kind: "preset_match", market_id: null, side_index: null, threshold: 1, enabled: true, name: "Sunday games", channels: ["push"],
    query: { view: "markets", win_prob_min: 0.7, _view: v, _view_name: "My Sundays" }, webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null,
  }])), view);
  await page.reload();
  await page.getByRole("listitem").filter({ hasText: "Sunday games" }).getByRole("button", { name: "Edit" }).click();
  const win = page.getByRole("dialog", { name: "Edit alert" });
  await expect(win.getByLabel("Which bets").locator("option:checked")).toHaveText("My Sundays");
  await win.getByText("More options").click();
  await win.getByLabel("Name (optional)").fill("Late games");
  await win.getByRole("button", { name: "Save" }).click();
  await expect(win).toBeHidden();
  const [r] = await rules(page);
  expect(r).toMatchObject({ name: "Late games", query: { win_prob_min: 0.7, _view: view, _view_name: "My Sundays" } });
  // and it can move to a list that exists
  await page.getByRole("listitem").filter({ hasText: "Late games" }).getByRole("button", { name: "Edit" }).click();
  await win.getByLabel("Which bets").selectOption("builtin:likely");
  await win.getByRole("button", { name: "Save" }).click();
  await expect(win).toBeHidden();
  expect((await rules(page))[0]!.query).toMatchObject({ _view: "builtin:likely" });
});

test("a price alert switched to a list: the list shown is the one picked", async ({ page }) => {
  await page.goto("/alerts?market=no-such-bet&side=0");
  const win = page.getByRole("dialog", { name: "New alert" });
  await expect(win).toBeVisible({ timeout: 30_000 });
  await win.getByText("A new bet shows up").click();
  await expect(win.getByLabel("Which bets").locator("option:checked")).toHaveText("Most likely right now");
  await win.getByRole("button", { name: "Create alert" }).click();
  await expect(win).toBeHidden();
  expect((await rules(page))[0]).toMatchObject({ kind: "preset_match", query: { _view: "builtin:best" } });
});
