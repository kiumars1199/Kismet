// Dec 25: with a window open ("Add a bet"), Back (the edge swipe on an iPhone) left the whole page. It closes the window now, and a window closed
// with its X leaves nothing behind: the next Back goes to the page before, as it always did.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });
const add = (page: Page) => page.getByRole("button", { name: /add a bet/i }).first();
const win = (page: Page) => page.getByRole("dialog", { name: "Add a bet" });
const start = async (page: Page) => {
  await page.goto("/results");
  await page.goto("/bets");
  await page.waitForLoadState("networkidle");
  await add(page).tap();
  await expect(win(page)).toBeVisible();
};

test("Back closes the window and stays on the page; the next Back leaves", async ({ page }) => {
  await start(page);
  await page.goBack();
  await expect(win(page)).toBeHidden();
  await expect(page).toHaveURL(/\/bets$/);
  await expect(add(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

test("closed with its X, opened and closed again: one Back leaves the page", async ({ page }) => {
  await start(page);
  for (let i = 0; i < 2; i++) {
    await win(page).getByRole("button", { name: "Close" }).tap();
    await expect(win(page)).toBeHidden();
    if (i === 0) { await add(page).tap(); await expect(win(page)).toBeVisible(); }
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

test("a tab tapped after the window was closed: Back, Back ends on the page before", async ({ page }) => {
  await start(page);
  await win(page).getByRole("button", { name: "Close" }).tap();
  await page.getByRole("navigation", { name: "Main" }).last().getByRole("link", { name: "Parlay" }).tap();
  await expect(page).toHaveURL(/\/combos$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/bets$/);
  await expect(win(page)).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

test("late in a long visit (a browser keeps 50 steps): Back still goes one page", async ({ page }) => {
  await page.goto("/results");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => { for (let i = 0; i < 60; i++) history.pushState(history.state, "", location.href); });
  expect(await page.evaluate(() => history.length)).toBeLessThan(60);
  const tab = (name: string) => page.getByRole("navigation", { name: "Main" }).last().getByRole("link", { name }).tap();
  await tab("My bets");
  await expect(page).toHaveURL(/\/bets$/);
  await add(page).tap();
  await win(page).getByRole("button", { name: "Close" }).tap();
  await expect(win(page)).toBeHidden();
  await tab("Parlay");
  await expect(page).toHaveURL(/\/combos$/);
  await page.goBack();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/bets$/);   // went on to Results until Dec 29
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

test("Share on a bet: Back closes the share window, not the bet", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.locator("[data-row] a").first().tap();
  const share = page.getByTestId("share-bet").first();
  await share.tap();
  const sheet = page.getByRole("dialog", { name: /share/i });
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/[?&]m=/);
  await expect(share).toBeVisible();
  await page.goBack();
  await expect(page).not.toHaveURL(/[?&]m=/);
});

for (const [name, button, panel] of [["Menu", /^Menu$/, "[data-testid=account-menu]"], ["bell", /^Alerts/, "[aria-label='Alerts inbox']"]] as const) {
  test(`the ${name}: Back closes it and stays on the page`, async ({ page }) => {
    await page.goto("/results");
    await page.goto("/bets");
    await page.waitForLoadState("networkidle");
    await page.locator("header").getByRole("button", { name: button }).tap();
    await expect(page.locator(panel)).toBeVisible();
    await page.goBack();
    await expect(page.locator(panel)).toBeHidden();
    await expect(page).toHaveURL(/\/bets$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/results$/);
  });
}

test("a page opened from the Menu: one Back returns to the page, menu shut", async ({ page }) => {
  await page.goto("/bets");
  await page.waitForLoadState("networkidle");
  await page.locator("header").getByRole("button", { name: "Menu" }).tap();
  await page.getByTestId("account-menu").getByRole("link", { name: /^Results/ }).tap();
  await expect(page).toHaveURL(/\/results$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/bets$/);
  await expect(page.getByTestId("account-menu")).toBeHidden();
});

test("More filters: Back closes the sheet and keeps what was picked", async ({ page }) => {
  await page.goto("/markets");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /more filters/i }).first().tap();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await expect(sheet).toBeVisible();
  await sheet.getByText("Group by event").tap();
  await expect(page).toHaveURL(/\?/);
  await sheet.getByLabel(/per page/i).selectOption({ index: 0 });
  await page.waitForTimeout(500);
  const picked = page.url();
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(picked);
  await page.waitForTimeout(500);
  expect(page.url()).toBe(picked);
});

const step2 = async (page: Page) => {
  await win(page).getByRole("button", { name: /I can't find it/ }).tap();
  await expect(win(page).getByLabel("What did you bet on?")).toBeVisible();
};
const step1 = (page: Page) => expect(win(page).getByLabel("Find the bet you placed")).toBeVisible();

test("Add a bet, second step: Back goes to the first, then closes, then leaves", async ({ page }) => {
  await start(page);
  await step2(page);
  await page.goBack();
  await step1(page);
  await page.goBack();
  await expect(win(page)).toBeHidden();
  await expect(page).toHaveURL(/\/bets$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

test("Add a bet, second step, its own Back button: one Back closes, the next leaves", async ({ page }) => {
  await start(page);
  await step2(page);
  await win(page).getByRole("button", { name: "Back", exact: true }).tap();
  await step1(page);
  await page.goBack();
  await expect(win(page)).toBeHidden();
  await expect(page).toHaveURL(/\/bets$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

for (const way of ["X on the second step", "Back button, then X"]) {
  test(`Add a bet closed (${way}): one Back leaves the page`, async ({ page }) => {
    await start(page);
    await step2(page);
    if (way.startsWith("Back")) { await win(page).getByRole("button", { name: "Back", exact: true }).tap(); await step1(page); }
    await win(page).getByRole("button", { name: "Close" }).tap();
    await expect(win(page)).toBeHidden();
    await page.goBack();
    await expect(page).toHaveURL(/\/results$/);
  });
}

test("a sport tapped twice is one step: Back undoes it at once", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const chip = page.getByText("Soccer", { exact: true }).first();
  await chip.tap();
  await expect(page).toHaveURL(/t=sports\.soccer/);
  await chip.tap();
  await page.waitForTimeout(400);
  await expect(page).toHaveURL(/t=sports\.soccer/);
  await page.goBack();
  await expect(page).not.toHaveURL(/t=sports\.soccer/);
});

test("Saved views: Back closes the list and stays; a view picked there is undone by one Back", async ({ page }) => {
  const list = page.getByRole("dialog", { name: "Saved views" });
  const save = page.getByRole("dialog", { name: "Save this view" });
  await page.goto("/markets?t=sports.nfl");
  await page.waitForLoadState("networkidle");
  const more = page.getByRole("button", { name: "Saved views and export" });
  await more.tap();
  await page.getByRole("button", { name: "+ Save this view" }).tap();
  await save.getByRole("textbox", { name: "Name" }).fill("My NFL");
  await save.getByRole("button", { name: "Save", exact: true }).tap();
  await expect(save).toBeHidden();

  await page.goto("/results");
  await page.goto("/markets");
  await page.waitForLoadState("networkidle");
  await more.tap();
  await page.getByTestId("saved-views").tap();
  await expect(list).toBeVisible();
  await page.goBack();
  await expect(list).toBeHidden();
  await expect(page).toHaveURL(/\/markets$/);

  await page.getByTestId("saved-views").tap();
  await list.getByRole("button", { name: "Apply My NFL" }).tap();
  await expect(list).toBeHidden();
  await expect(page).toHaveURL(/t=sports\.nfl/);
  await page.goBack();
  await expect(page).toHaveURL(/\/markets$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

test("Saved views inside Today's Filters: Back goes to the Filters, then closes them", async ({ page }) => {
  const list = page.getByRole("dialog", { name: "Saved views" });
  await page.goto("/results");
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("filters-button").tap();
  await page.getByTestId("saved-views").tap();
  await expect(list).toBeVisible();
  await page.goBack();
  await expect(list).toBeHidden();
  await expect(page.getByTestId("today-controls")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("today-controls")).toBeHidden();
  await expect(page).not.toHaveURL(/results/);
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

test("Saved views inside Today's Filters, closed with its X: the Filters are still there, not an empty window", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("filters-button").tap();
  await page.getByTestId("saved-views").tap();
  await page.getByRole("button", { name: "Close saved views" }).tap();
  await expect(page.getByRole("dialog", { name: "Saved views" })).toBeHidden();
  await expect(page.getByTestId("today-controls")).toBeVisible();
});

// Dec 29: a bet's own window (Polymarket) opens as a step of its own, and the X only put the list's address on that step: the next Back did nothing.
test("a bet closed with its X, twice, and once with Back: one Back then leaves the page", async ({ page }) => {
  const bet = page.getByRole("dialog", { name: "Market details" });
  const open = async () => { await page.locator("[data-row] a").first().tap(); await expect(bet).toBeVisible(); };
  await page.goto("/results");
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  for (let i = 0; i < 2; i++) {
    await open();
    await bet.getByRole("button", { name: "Close" }).first().tap();
    await expect(bet).toBeHidden();
  }
  await open();
  await page.goBack();
  await expect(bet).toBeHidden();
  await expect(page).not.toHaveURL(/results/);
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});

test("a bet opened straight from its link, closed with its X: Back goes to the page before", async ({ page }) => {
  await page.goto("/");
  const href = await page.locator("[data-row] a").first().getAttribute("href");
  await page.goto("/results");
  await page.goto(`/${href!.replace(/^\//, "")}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("dialog", { name: "Market details" }).getByRole("button", { name: "Close" }).first().tap();
  await expect(page).not.toHaveURL(/[?&]m=/);
  await page.goBack();
  await expect(page).toHaveURL(/\/results$/);
});
