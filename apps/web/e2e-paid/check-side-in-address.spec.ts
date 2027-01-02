// Check a bet, the other side of a bet (Dec 27). Tapping "No" changed the figures but the address kept saying side=0, so pulling down to
// refresh brought "Yes" back and a copied address opened the wrong side. On Pro and Premium the address follows the side shown: in place,
// with no new check. On Free it stays: the one check a day is counted per side, so the address keeps the side that was checked and a
// refresh shows the result again instead of "you've used it".
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

async function signInAsPro(page: Page, email: string) {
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
  const me = await (await page.request.get("/api/me")).json();
  const res = await page.request.patch(`/e2e-mock/supabase/rest/v1/subscriptions?user_id=eq.${me.user.id}`, {
    headers: { authorization: "Bearer e2e-service", apikey: "e2e-service", "content-type": "application/json" }, data: { comp_tier: "pro" },
  });
  expect(res.status()).toBeLessThan(300);
  expect((await (await page.request.get("/api/me")).json()).tier).toBe("pro");
}

/** Search, open the first Polymarket result, and return which side opened and the other one. */
async function openABet(page: Page) {
  await page.goto("/check");
  const box = page.locator("#check-q");
  await expect(async () => { await box.fill("chicago"); await box.press("Enter"); await expect(page.locator("main button", { hasText: "Polymarket" }).first()).toBeVisible({ timeout: 5_000 }); }).toPass({ timeout: 60_000 });
  await page.locator("main button", { hasText: "Polymarket" }).first().click();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const opened = new URL(page.url()).searchParams.get("side")!;
  return { opened, other: opened === "0" ? "1" : "0" };
}
const sides = (page: Page) => page.getByRole("group", { name: "Side" }).getByRole("button");

test("Pro: tap the other side: the address names it, a refresh keeps it, Back still leaves the bet, and the bet is not asked for again", async ({ page }) => {
  test.setTimeout(240_000);
  await signInAsPro(page, `side-address-${Date.now()}@example.com`);
  let checks = 0;
  page.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname === "/api/check") checks++; });
  const { other } = await openABet(page);
  const paysBefore = await page.getByTestId("chk-mult").innerText();

  await sides(page).nth(Number(other)).click();
  await expect(sides(page).nth(Number(other))).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(new RegExp(`/check\\?m=[^&]+&side=${other}$`));
  await expect(page.getByTestId("chk-mult")).not.toHaveText(paysBefore);
  const paysOther = await page.getByTestId("chk-mult").innerText();
  await page.waitForTimeout(1_000);
  expect(checks, "switching sides does not ask for the bet again").toBe(1);

  await page.reload();
  await expect(page.getByTestId("chk-mult")).toHaveText(paysOther, { timeout: 30_000 });
  await expect(sides(page).nth(Number(other))).toHaveAttribute("aria-pressed", "true");

  await page.goBack();   // the side change replaced the address: Back leaves the bet
  await expect(page).not.toHaveURL(/[?&]m=/);
});

test.describe("signed out, on Free's one check a day", () => {
  test.use({ extraHTTPHeaders: { "x-e2e-device": `side-address-${Date.now()}` } });

  test("tap the other side and refresh: the result is still there, not the daily limit", async ({ page }) => {
    test.setTimeout(120_000);
    const { opened, other } = await openABet(page);
    const paysOpened = await page.getByTestId("chk-mult").innerText();
    await sides(page).nth(Number(other)).click();
    await expect(sides(page).nth(Number(other))).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("chk-mult")).not.toHaveText(paysOpened);   // the figures do switch
    await expect(page).toHaveURL(new RegExp(`/check\\?m=[^&]+&side=${opened}$`));   // the address keeps the side that was checked

    await page.reload();
    await expect(page.getByTestId("chk-mult")).toHaveText(paysOpened, { timeout: 30_000 });
    await expect(page.getByText("you've used it")).toHaveCount(0);
  });
});
