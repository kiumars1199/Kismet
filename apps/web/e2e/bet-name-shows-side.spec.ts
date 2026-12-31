// Dec 30: "Luke Humphries vs Jermaine Wattimena: Jermaine Wattimena not to win" was cut before "not to win" in the parlay and on dashboards, so it read as the opposite bet.
import { expect, test, type Locator } from "@playwright/test";

test.use({ viewport: { width: 375, height: 667 } });

const NAME = "Luke Humphries vs Jermaine Wattimena: Jermaine Wattimena not to win";
const whole = (l: Locator) => expect.poll(() => l.evaluate((el) => el.scrollHeight - el.clientHeight <= 2 && el.scrollWidth <= el.clientWidth + 1)).toBe(true);

test("the parlay and its list show a long name to its end", async ({ page }) => {
  await page.clock.setFixedTime(1_794_873_437_000);   // the sample bets' own time
  await page.goto("/combos");
  const card = page.locator("main").getByTestId("parlay-bet").first();
  await card.getByTestId("parlay-add").click();
  const leg = page.getByTestId("parlay-leg").first().locator("p > span").first();
  await expect(leg).toBeVisible();
  for (const name of [leg, card.locator("h3")]) {
    await name.evaluate((el, t) => { el.textContent = t; }, NAME);   // the sample bets' own names are short
    await whole(name);
  }
});

test("a dashboard's saved bets and alerts show a long name to its end", async ({ page }) => {
  await page.goto("/dashboards");
  await page.evaluate((title) => {
    const at = new Date().toISOString();
    const base = () => ({ id: crypto.randomUUID(), user_id: "local", created_at: at, updated_at: at });
    const put = (k: string, row: object) => localStorage.setItem(`me:v1:${k}`, JSON.stringify([{ ...base(), ...row }]));
    put("watchlist", { market_id: "long", side_index: 0, note: null, target_price: null, snapshot: { question: title, ask: 0.8 } });
    put("alert_events", { rule_id: "r", market_id: "long", side_index: 0, dedupe_key: "k", fired_at: at, read_at: null, payload: { title, message: "Price dropped to 49%, your alert was 50%" } });
  }, NAME);
  await page.reload();
  await page.getByRole("button", { name: "Create my first dashboard" }).click();
  await page.waitForURL(/\/dashboards\/.+/);
  for (const kind of ["My list", "Latest alerts"]) {
    const box = page.locator("main section").filter({ has: page.getByRole("heading", { name: kind, exact: true }) });
    if (!(await box.count())) {
      await page.getByRole("button", { name: "Add a box" }).first().click();
      const dialog = page.getByRole("dialog");
      await dialog.locator("select").first().selectOption({ label: kind });
      await dialog.getByRole("button", { name: "Add", exact: true }).click();
    }
    const name = box.getByText(NAME, { exact: true });
    await expect(name).toBeVisible();
    await whole(name);
  }
});
