// Dec 24: a Kalshi bet's page had no way into a parlay, no alert and nothing to send a friend (the Polymarket page has all three).
import { expect, test, type Page } from "./fixtures";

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

test("Kalshi bet page: add to a parlay, set an alert, copy the link", async ({ page, context }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signIn(page, `kalshi-actions-${Date.now()}@example.com`);
  const id = "kalshi:KXNFLGAME-26DEC00-X", at = `/m/${encodeURIComponent(id)}?side=0`;

  await page.goto(at);
  const title = (await page.getByTestId("kalshi-detail").getByRole("heading", { level: 1 }).innerText()).trim();
  await page.getByTestId("add-combo-checker").click();
  await expect(page).toHaveURL(/\/check\/combo/, { timeout: 30_000 });
  await expect(page.getByRole("main")).toContainText(title, { timeout: 30_000 });

  await page.goto(at);
  await page.getByTestId("kalshi-alert").click();
  await expect(page).toHaveURL(/\/alerts/, { timeout: 30_000 });
  await expect(page.getByRole("main")).toContainText("Alerts come with Pro", { timeout: 30_000 });   // this account is Free; Pro gets the form filled in

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(at);
  const share = page.getByRole("button", { name: "Share", exact: true });   // by its name, as a screen reader finds it: it had none until Dec 30
  // on a phone: the bet's name goes with the link
  await page.evaluate(() => {
    const w = window as unknown as { sent?: ShareData }, wide = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === "(pointer: coarse)" ? ({ matches: true } as MediaQueryList) : wide(q));
    Object.defineProperty(navigator, "share", { configurable: true, value: async (d: ShareData) => { w.sent = d; } });
  });
  await share.click();
  expect(await page.evaluate(() => (window as unknown as { sent?: ShareData }).sent)).toEqual({ title, text: title, url: new URL(at, page.url()).toString() });
  await page.reload();
  await share.click();
  await expect(page.getByTestId("share-link")).toHaveText("Link copied");
  await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toHaveCount(1);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(new URL(at, page.url()).toString());
  for (const t of ["add-combo-checker", "kalshi-alert", "share-link"]) expect((await page.getByTestId(t).boundingBox())!.height, t).toBeGreaterThanOrEqual(44);
});
