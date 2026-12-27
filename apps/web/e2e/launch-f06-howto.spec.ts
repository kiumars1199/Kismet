// F6 (SPEC): the "How to bet this" guide: 3 steps and a link that opens the market on the venue; opens and closes at 390 px.
// Opened here from /check (the card button comes with the BetCard task).
import { expect, test } from "@playwright/test";
import { openFirst } from "./ice";

test("how to bet this at 390px: 3 steps, the venue link, close", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const id = await page.locator("[data-row] h3 a").first().getAttribute("href").then((x) => new URL(x!, "http://x").searchParams.get("m")!);
  await page.goto(`/check?m=${id}&side=0`);
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 20_000 });   // the result is in (a bet we do not rate has no score tile, Dec 27)
  await expect(page.getByTestId("howto")).toHaveCount(0);
  await page.getByRole("button", { name: "How to bet this" }).click();
  const guide = page.getByTestId("howto");
  // nothing is known available (F9 not merged / no state): no venue preselected, each venue says to check
  await expect(guide.getByTestId("howto-steps")).toHaveCount(0);
  await expect(guide.getByTestId("howto-link")).toHaveCount(0);
  await expect(guide.getByTestId("howto-avail").first()).toContainText(/^Check .+ for /);
  await guide.locator("[data-testid^=howto-venue-]").first().click();
  await expect(guide.locator("[data-testid=howto-steps] li")).toHaveCount(3);
  await expect(guide.getByTestId("howto-avail-line")).toContainText("Check ");
  await expect(guide.getByTestId("howto-link")).toHaveAttribute("href", /^https:\/\/polymarket\.(com|us)\//);
  // sources one tap away
  await guide.getByTestId("howto-sources").locator("summary").click();
  await expect(guide.getByTestId("howto-sources").locator("a")).toHaveCount(3);
  await expect(guide.getByTestId("howto-sources")).toContainText(/Read [A-Z][a-z]{2} \d{1,2}, 20\d\d/);
  // exactly one afford note on the page
  await expect(page.getByText("afford to lose")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await guide.getByRole("button", { name: "Close" }).click();
  await expect(page.getByTestId("howto")).toHaveCount(0);
});

test("how to bet this from a bet's detail at 390px: the 3 steps, pick a venue, steps, sources, link, close", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const card = await openFirst(page);
  // v2 (A-Detail "How to place it"): the detail always shows its 3 plain steps; the venue guide opens from the button under them
  await expect(card.getByTestId("how-to-place").locator("ol li")).toHaveCount(3);
  await card.getByRole("button", { name: "How to bet this" }).click();
  const guide = card.getByTestId("howto");
  await expect(guide.getByTestId("howto-steps")).toHaveCount(0);                       // no venue assumed
  await guide.locator("[data-testid^=howto-venue-]").first().click();
  await expect(guide.locator("[data-testid=howto-steps] li")).toHaveCount(3);
  await guide.getByTestId("howto-sources").locator("summary").click();
  await expect(guide.getByTestId("howto-sources").locator("a")).toHaveCount(3);
  await expect(guide.getByTestId("howto-link")).toHaveAttribute("href", /^https:\/\//);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await guide.getByRole("button", { name: "Close" }).click();
  await expect(card.getByTestId("howto")).toHaveCount(0);
});

test("the guide's check-your-state line opens the signed-out state picker, then comes back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const id = await page.locator("[data-row] h3 a").first().getAttribute("href").then((x) => new URL(x!, "http://x").searchParams.get("m")!);
  await page.goto(`/check?m=${id}&side=0`);
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 20_000 });   // the result is in (a bet we do not rate has no score tile, Dec 27)
  await page.getByRole("button", { name: "How to bet this" }).click();
  const guide = page.getByTestId("howto");
  await guide.locator("[data-testid^=howto-venue-]").first().click();
  const link = guide.getByTestId("howto-avail-line").getByTestId("state-link");
  await expect(link).toHaveAttribute("href", /^\/state\?next=%2Fcheck/);
  await link.click();
  await expect(page).toHaveURL(/\/state\?next=%2Fcheck/);   // the F9 picker, not /settings#state
  await expect(page).not.toHaveURL(/settings/);
});
