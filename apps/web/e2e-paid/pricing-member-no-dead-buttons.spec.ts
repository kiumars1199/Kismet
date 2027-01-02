// Pricing for someone already on a paid plan (Dec 27). Two buttons offered what they have: the Free card said "Start free" (a link to
// sign-up, for someone signed in), and the bar that follows the cards was a big bright "Your plan" with "That's $10/mo. Cancel anytime."
// under it. The Free card now says it is included, and the bar shows only for a plan they can still get.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

async function signIn(page: Page, email: string) {
  await page.goto("/login?next=/pricing");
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
    await expect(page).toHaveURL(/\/pricing$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}
/** A paid plan through the mock database (service role), as a comp grant writes it. */
async function plan(page: Page, tier: "pro" | "premium") {
  const me = await (await page.request.get("/api/me")).json();
  const res = await page.request.patch(`/e2e-mock/supabase/rest/v1/subscriptions?user_id=eq.${me.user.id}`, {
    headers: { authorization: "Bearer e2e-service", apikey: "e2e-service", "content-type": "application/json" }, data: { comp_tier: tier },
  });
  expect(res.status()).toBeLessThan(300);
  expect((await (await page.request.get("/api/me")).json()).tier).toBe(tier);
  await page.goto("/pricing");
}
/** Scroll until the chosen card's own button is above the screen: where the bar shows, when it has something to offer. */
async function pastTheCards(page: Page) {
  await page.getByRole("heading", { name: "Compare plans" }).scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(600);
}

test("on Pro: the Free card says it is included, and no bar offers Pro again; choosing Premium brings the bar for Premium", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, `member-pro-${Date.now()}@example.com`);
  await plan(page, "pro");
  const free = page.getByTestId("included-free");
  await expect(free).toBeVisible();   // drawn: the text is in the page's HTML before its styles are
  await expect(free).toHaveText("Included in your plan");
  await expect(free).toHaveAttribute("href", "/account");
  await expect(page.getByRole("link", { name: "Start free" })).toHaveCount(0);
  expect((await free.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await pastTheCards(page);
  await expect(page.getByTestId("plans-sticky")).toHaveCount(0);

  // the plan they can still get: tap its card, and the bar is for it
  await page.getByRole("heading", { name: "Premium", exact: true }).scrollIntoViewIfNeeded();
  await page.getByRole("heading", { name: "Premium", exact: true }).click();
  const bar = page.getByTestId("plans-sticky");
  await expect(async () => { await pastTheCards(page); await expect(bar).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 30_000 });
  await expect(bar).toContainText("Premium");
  await expect(bar).not.toContainText("Your plan");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});

test("on Premium: nothing left to buy, so no bar at all, and Free and Pro both say included", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, `member-prem-${Date.now()}@example.com`);
  await plan(page, "premium");
  await expect(page.getByTestId("included-free")).toBeVisible();
  await expect(page.getByTestId("included-free")).toHaveText("Included in your plan");
  await expect(page.getByTestId("included-pro")).toHaveText("Included in your plan");
  await pastTheCards(page);
  await expect(page.getByTestId("plans-sticky")).toHaveCount(0);
  await page.getByRole("heading", { name: "Pro", exact: true }).scrollIntoViewIfNeeded();
  await page.getByRole("heading", { name: "Pro", exact: true }).click();
  await pastTheCards(page);
  await expect(page.getByTestId("plans-sticky")).toHaveCount(0);
});

test("a visitor still gets the bar", async ({ page }) => {
  await page.goto("/pricing");
  const bar = page.getByTestId("plans-sticky");
  await expect(async () => { await pastTheCards(page); await expect(bar).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 30_000 });
  await expect(bar).toContainText("Start Pro trial");
  await expect(page.getByRole("link", { name: "Start free" })).toHaveCount(1);
});
