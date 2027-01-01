// A Pricing tab left open while the plan was bought in another: "Start trial" is answered "You already have a plan…" with a way to
// Account. The link sat inside the sentence, and its 44 px of tap height pushed the sentence's two lines far apart; and the page went on
// offering a trial it had just refused (walk-through, Jan 1).
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("'You already have a plan': the sentence is set normally, the link is on its own line, and the account is read again", async ({ page }) => {
  const email = `has-plan-${Date.now()}@example.com`;
  await page.goto("/signup?next=%2Fpricing");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url).catch(() => undefined);
  await page.waitForLoadState("load");

  await page.goto("/pricing");
  const button = page.getByTestId("checkout-pro");
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  await page.route("**/api/stripe/checkout", (r) => r.fulfill({ status: 409, contentType: "application/json",
    body: JSON.stringify({ error: "You already have a plan. To change or cancel it, open Manage billing on your Account page.", account: "/account" }) }));
  let asked = 0;
  page.on("request", (r) => { if (new URL(r.url()).pathname === "/api/me") asked++; });
  await button.click();
  const link = page.getByTestId("to-account-pro");
  await expect(link).toBeVisible({ timeout: 15_000 });
  const box = await link.evaluate((a) => {
    const p = a.parentElement!, r = document.createRange();
    r.selectNodeContents(p.firstChild!);   // the sentence itself
    const lines = [...r.getClientRects()], l = a.getBoundingClientRect();
    return { lineGap: lines.length > 1 ? lines[1]!.top - lines[0]!.top : 0, textBottom: Math.max(...lines.map((x) => x.bottom)), linkTop: l.top, linkH: l.height, lines: lines.length };
  });
  expect(box.lines, "the sentence wraps at this width").toBeGreaterThan(1);
  expect(box.lineGap, "lines of one sentence, not 44 px apart").toBeLessThan(24);
  expect(box.linkTop, "the link is under the sentence").toBeGreaterThanOrEqual(box.textBottom - 1);
  expect(box.linkH).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  await expect.poll(() => asked, { message: "the account is read again" }).toBeGreaterThan(0);
  await link.click();
  await expect(page).toHaveURL(/\/account/, { timeout: 30_000 });
});
