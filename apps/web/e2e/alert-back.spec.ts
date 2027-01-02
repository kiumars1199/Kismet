// "Alert me" on a bet opens the alert window on /alerts. With the alert made, or the window closed, the first Back did nothing (Dec 28):
// it went from /alerts to the /alerts?market=… under it, the same page.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });
const BET = "/m/kalshi:KXNBAGAME-26NOV19LACSAS-SAS";
const rules = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem("me:v1:alert_rules") ?? "[]") as { kind: string }[]).length);

for (const [slow, held] of [["the page", /\/alerts\?.*_rsc=/], ["the bet", /\/api\/markets\/kalshi/], ["nothing", /never/]] as const) {
  for (const button of [/^Close$/, /^(Create|Save)/]) {
    test(`${slow} slow to answer, then ${button.source}: one Back returns to the bet`, async ({ page }) => {
      await page.route(held, async (route) => { await new Promise((r) => setTimeout(r, 700)); await route.continue().catch(() => {}); });
      await page.goto(BET);
      await page.getByRole("main").getByRole("link", { name: "Alert me" }).first().click();
      const dialog = page.getByRole("dialog", { name: "New alert" });
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(/\/alerts$/);
      await page.waitForTimeout(900);
      await dialog.getByRole("button", { name: button }).last().click();
      await expect(dialog).toHaveCount(0);
      expect(await rules(page)).toBe(button.source === "^Close$" ? 0 : 1);
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`${BET}$|/m/kalshi`));
      await expect(page.getByRole("main").getByRole("link", { name: "Alert me" }).first()).toBeVisible();
    });
  }
}

test("opened straight from a link: the window, a clean address, and a refresh doesn't open it again", async ({ page }) => {
  await page.goto("/alerts?market=kalshi:KXNBAGAME-26NOV19LACSAS-SAS&side=0&tab=rules");
  await expect(page.getByRole("dialog", { name: "New alert" })).toBeVisible();
  await expect(page).toHaveURL(/\/alerts\?tab=rules$/);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Alerts" })).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("Back from an alert's bet returns to the inbox it was tapped in", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("me:v1:alert_events", JSON.stringify([{ id: "e1", rule_id: "r1", market_id: "kalshi:KXNBAGAME-26NOV19LACSAS-SAS", side_index: 0, fired_at: new Date().toISOString(), read_at: null, channels_sent: [], payload: { title: "The Spurs price dropped", message: "Now 60%", rule_name: "Spurs" } }])));
  await page.goto("/alerts");
  await page.getByRole("tab", { name: /^Inbox/ }).click();
  await expect(page).toHaveURL(/\/alerts\?tab=inbox$/);
  await page.getByTestId("inbox").getByRole("button", { name: /The Spurs price dropped/ }).click();
  await expect(page).toHaveURL(/\/m\/kalshi/);
  await page.goBack();
  await expect(page.getByTestId("inbox")).toBeVisible();
  await page.getByRole("tab", { name: "Alerts you made" }).click();
  await expect(page).toHaveURL(/\/alerts$/);
});
