// M7 launch polish, as a person sees it (docs/launch/later.md):
//  1. Free opening /m/<id> directly for a bet whose 5-point floor reads at or below its price gets the plain chance view, never "X% / price X%".
//  7. A payout range with no bets is not the view: the page moves to the next range that has bets.
//  8. A signed-out /?m=<id> shows the bet (its teaser) with sign-up and log-in, not the sign-up wall.
import { expect, test, type Page } from "./fixtures";

// fixture bet 6674167 (test/fixtures/flags.json): our chance 95.5% (Free sees 95%), price 95%: the "95% / price 95%" case
const STUCK = "6674167";
const TEASER_LINE = "Kismet shows the chance to win and what it pays. Sign up free to see both.";

async function signIn(page: Page, email: string) {
  await page.goto("/login?next=/account");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: /Email me a sign-(in|up) link/ })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  for (const box of await page.getByRole("checkbox").all()) if (!(await box.isChecked())) await box.check();
  await page.getByRole("button", { name: /Email me a sign-(in|up) link/ }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/account$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

test("8: signed out, /?m=<id> shows the bet with sign-up and log-in, not the wall", async ({ page, request }) => {
  const res = await request.get(`/?m=${STUCK}&side=0&ref=abc`, { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  const to = new URL(res.headers()["location"]!, "http://x");
  expect(to.pathname + to.search).toBe(`/m/${STUCK}?side=0&ref=abc`);

  await page.goto(`/?m=${STUCK}&side=0`);
  await expect(page).toHaveURL(new RegExp(`/m/${STUCK}`));
  await expect(page.getByTestId("teaser")).toBeVisible();
  await expect(page.getByTestId("teaser")).toContainText(TEASER_LINE);
  await expect(page.getByTestId("teaser").getByRole("link", { name: "Sign up free" })).toHaveAttribute("href", new RegExp(`^/signup\\?next=${encodeURIComponent(`/m/${STUCK}`)}`));
  await expect(page.getByTestId("teaser").getByRole("link", { name: "Log in" })).toHaveAttribute("href", new RegExp(`^/login\\?next=${encodeURIComponent(`/m/${STUCK}`)}`));
});

test("1 and 7: a Free account opening a bet directly gets the plain view; an empty payout range moves to one with bets", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `m7-${Date.now()}@example.com`);

  // 1: Free's banded chance reads at the price (95% / 95%): no "Kismet 95 / Price 95", no gap sentence about an edge
  await page.goto(`/m/${STUCK}`);
  const hero = page.getByTestId("ice-hero");
  await expect(hero).toBeVisible();
  await expect(page.getByTestId("chance-line")).toBeVisible();
  await expect(page.getByTestId("gap-sentence")).not.toContainText(/edge|That gap/i);
  await expect(hero).not.toContainText("Kismet");
  await expect(hero).not.toContainText(/\d+%\s*\/\s*price/i);

  // 7: the fixture has bets at 1.1–1.5x and 1.5–3x and none at 3x+ (test/fixtures): the 3x+ tab does not stay empty
  await page.goto("/");
  await expect(page.getByTestId("range-big")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("range-safer")).not.toContainText(/\b0 bets\b/, { timeout: 30_000 });   // the tab counts have loaded
  await page.getByTestId("range-big").click();
  await expect(page.getByTestId("range-big")).toHaveAttribute("aria-selected", "false", { timeout: 30_000 });
  await expect(page.locator('[role="tab"][aria-selected="true"]')).toHaveCount(1);
  await expect(page.getByTestId("ice-empty")).toHaveCount(0);
  await expect(page.locator("[data-row]").first()).toBeVisible({ timeout: 30_000 });
});
