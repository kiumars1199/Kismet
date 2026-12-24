// Check a bet, signed out, at a phone's width (Dec 24): after the result there was no next step but the small "Sign up" in the header.
// A card under the result leads to sign-up with the front page's own button; a signed-in visitor never sees it.
import { expect, test, type Page } from "./fixtures";

async function signIn(page: Page, email: string) {
  await page.goto("/login?next=/account");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/account$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}
/** Each test is its own device for the signed-out daily count (honored only under E2E_MOCK). */
const ownDevice = (page: Page) => page.context().setExtraHTTPHeaders({ "x-e2e-device": `t-${Date.now()}-${Math.random().toString(36).slice(2)}` });
const BET = "/check?m=6417673&side=0";   // a fixture market (test/fixtures/markets.json)

test("signed out at 440 px: the result ends with a sign-up card, and its button opens sign-up", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await ownDevice(page);
  await page.goto(BET);
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 30_000 });
  const card = page.getByTestId("check-signup");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Today's bets most likely to win");
  await expect(card).toContainText("Free. No card needed.");
  const cta = card.getByRole("link", { name: "See today's bets, free" });
  expect((await cta.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  // last thing in the result: nothing of the result sits under it
  const [cardBox, resultBox] = await Promise.all([card.boundingBox(), page.getByTestId("chk-score").boundingBox()]);
  expect(cardBox!.y).toBeGreaterThan(resultBox!.y + resultBox!.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  await cta.click();
  await expect(page).toHaveURL(/\/signup$/);
});

test("signed out, before any check: no sign-up card on the empty page", async ({ page }) => {
  await ownDevice(page);
  await page.goto("/check");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("check-signup")).toHaveCount(0);
});

test("signed in: no sign-up card under the result", async ({ page }) => {
  await ownDevice(page);
  await signIn(page, `chk-card-${Date.now()}@example.com`);
  await page.goto(BET);
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("check-signup")).toHaveCount(0);
});
