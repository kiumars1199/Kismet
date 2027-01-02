// Jan 2, slow phone: a signed-in Free member tapped "Monthly" and then "Start trial" before the page's code had started. The kept tap on
// the button was made again before the page had drawn the Monthly tap: the YEARLY plan went to checkout while the screen said Monthly
// and "$11.99 a month". Reproduced 3 times out of 3 before the fix, with the phone slowed the same way as here.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("Monthly, then Start trial, both before the code starts: the monthly plan goes to checkout, and the screen says monthly", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the phone is slowed through Chromium's own controls");
  test.setTimeout(120_000);
  const email = `early-monthly-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url).catch(() => undefined);
  await page.waitForURL(/\/onboarding/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Skip setup" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/onboarding"), { timeout: 30_000 });

  const sent: string[] = [];
  await page.route("**/api/stripe/checkout", async (route) => {
    sent.push((route.request().postDataJSON() as { price: string }).price);
    await new Promise((r) => setTimeout(r, 2_000));
    await route.fulfill({ status: 500, contentType: "text/html", body: "stopped here by the test" });
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 300, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (200 * 1024) / 8 });

  await page.goto("/pricing", { waitUntil: "commit" });
  const monthly = page.getByTestId("period-monthly");
  const pro = page.getByTestId("checkout-pro").first();
  await monthly.waitFor();
  await pro.waitFor();
  await monthly.click({ noWaitAfter: true });
  await page.waitForTimeout(150);
  await pro.click({ force: true, noWaitAfter: true });

  await expect.poll(() => sent.length, { timeout: 40_000 }).toBeGreaterThan(0);
  expect(sent).toEqual(["pro_monthly"]);                                   // what was asked for, once
  await expect(monthly).toHaveAttribute("aria-checked", "true");           // and the screen agrees with what is being bought
  await expect(page.locator("[data-period]").first()).toHaveAttribute("data-period", "monthly");
});
