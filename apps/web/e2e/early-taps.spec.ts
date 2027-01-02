// Dec 28: a page is drawn a second or two before its code has loaded on a slow phone. A tap on a button in that time did nothing at all.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

/** The page is on screen, its code is not. `open` lets the code load. */
async function drawn(page: Page, path: string) {
  let open = () => {};
  const gate = new Promise<void>((ok) => { open = ok; });
  await page.route(/_next\/static\/chunks\//, async (r) => { await gate; await r.continue().catch(() => {}); });
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error" && /Content Security|script-src/i.test(m.text())) errors.push(m.text()); });
  await page.goto(path, { waitUntil: "commit" });
  return { open: () => { expect(errors).toEqual([]); open(); } };
}

test("All bets: Kalshi tapped before the code starts is picked", async ({ page }) => {
  const { open } = await drawn(page, "/markets");
  await page.locator("main button:visible").filter({ hasText: /^Kalshi$/ }).first().click();
  open();
  await expect(page).toHaveURL(/ven=kalshi/);
});

test("All bets: More filters opens once, and stays open", async ({ page }) => {
  const { open } = await drawn(page, "/markets");
  await page.getByRole("button", { name: /More filters/ }).first().click();
  open();
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await page.waitForTimeout(700);
  await expect(page.locator("dialog[open]")).toHaveCount(1);
});

test("Parlay: + Add tapped before the code starts adds the bet, once", async ({ page }) => {
  await page.clock.setFixedTime(1_794_873_437_000);   // the sample bets' own time: later, their games are over and a parlay refuses them
  const { open } = await drawn(page, "/combos");
  await page.locator("main button:visible").filter({ hasText: /Add$/ }).first().click();
  open();
  await expect(page.getByText(/Your parlay · 1 bet/).first()).toBeVisible();
  await page.waitForTimeout(700);
  await expect(page.getByText(/Your parlay · 1 bet/).first()).toBeVisible();   // made twice, it would be out again
});

test("the menu tapped before the code starts opens, stays open, and closes on the next page", async ({ page }) => {
  const { open } = await drawn(page, "/combos");
  await page.getByRole("button", { name: "Menu" }).click();
  open();
  const menu = page.getByTestId("account-menu");
  await expect(menu).toBeVisible();
  await page.waitForTimeout(700);
  await expect(menu).toBeVisible();
  await menu.getByRole("link", { name: /^Calculators/ }).click();
  await page.waitForURL(/\/tools/);
  await expect(menu).toBeHidden();
});

test("another tap after it, and the first is not made", async ({ page }) => {
  const { open } = await drawn(page, "/markets");
  await page.getByRole("button", { name: /More filters/ }).first().click();
  await page.getByRole("heading", { level: 1 }).click();   // a tap on nothing: they stopped waiting for it
  open();
  await expect(page.locator("main button:visible").first()).toBeEnabled();
  await page.waitForTimeout(1_500);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("Today: a star tapped after the top of the page is live but before the cards are is saved, once", async ({ page }) => {
  let open = () => {};
  const gate = new Promise<void>((ok) => { open = ok; });
  await page.route(/_next\/static\/chunks\//, async (r) => {
    const answer = await r.fetch();
    if ((await answer.text()).includes("Saved to My list")) await gate;   // the cards' code alone is late
    await r.fulfill({ response: answer }).catch(() => {});
  });
  await page.goto("/?ven=kalshi", { waitUntil: "commit" });
  await page.waitForFunction(() => (window as { __early?: unknown }).__early === undefined && document.querySelector("[data-watch]"));   // the page's own keeper of early taps is done
  const star = page.locator("[data-watch]:visible").first();
  expect(await star.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps$")))).toBe(false);
  await star.click();
  await page.waitForTimeout(300);
  open();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(700);
  await expect(star).toHaveAttribute("aria-pressed", "true");   // made twice, it would be off again
});

// Dec 31: "50" stayed in the box over an answer for $10, and a state picked was on the screen but not saved.
test("Calculators: an amount and a site chosen before the code starts are the ones worked out", async ({ page }) => {
  const { open } = await drawn(page, "/tools");
  await page.getByLabel("You bet").fill("50");
  await page.getByLabel("Site and its fee").selectOption({ label: "No fee" });
  open();
  await expect(page.getByText(/ profit on \$50\.00/)).toBeVisible();
  await expect(page.getByLabel("You bet")).toHaveValue("50");
  await expect(page.getByLabel("Site and its fee")).toHaveValue("0:none");
  await expect(page.getByText("$73.53")).toBeVisible();   // 50 / 0.68: no fee taken out
});

test("Settings: an amount and a state chosen before the code starts are saved", async ({ page }) => {
  const { open } = await drawn(page, "/settings");
  await page.getByTestId("state-select").first().selectOption({ label: "Texas" });
  await page.getByLabel("How much you usually bet").first().fill("25");
  open();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("me:v1:profile"))).toContain("25");
  await page.waitForTimeout(500);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.reload();
  await expect(page.getByTestId("state-select").first()).toHaveValue("TX");
  await expect(page.getByLabel("How much you usually bet").first()).toHaveValue("25");
});
