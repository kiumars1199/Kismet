// Jan 2: a member paying monthly opened Pricing on Yearly and read "Your plan" under $119.99/yr; on Monthly, "Your plan" again. Both
// periods claimed to be theirs. Pricing now opens on the period they pay by, and on the other one the button says how theirs is billed.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

async function buy(page: Page, plan: "pro" | "premium", monthly: boolean) {
  const email = `yourplan-${plan}-${Date.now()}@example.com`;
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  if (monthly) await page.getByTestId("period-monthly").click();
  await expect(page.getByTestId(`start-trial-${plan}`)).toHaveAttribute("href", new RegExp(`${plan}_${monthly ? "monthly" : "yearly"}$`));
  await page.getByTestId(`start-trial-${plan}`).click();
  await expect(page).toHaveURL(/\/signup\?next=/, { timeout: 30_000 });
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
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 90_000 });   // the mock checkout pays and comes back
}

for (const [monthly, mine, other, opens] of [[true, "Monthly", "Yearly", "monthly"], [false, "Yearly", "Monthly", "yearly"]] as const) {
  test(`Pro billed ${opens}: Pricing opens on ${mine} with "Your plan", and ${other} says how the plan is billed`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setExtraHTTPHeaders({ "x-e2e-device": `yp-${opens}-${Date.now()}` });
    await buy(page, "pro", monthly);
    await expect(async () => { await page.reload(); await expect(page.getByTestId("plan-period")).toContainText(`Billed ${opens}`, { timeout: 5_000 }); }).toPass({ timeout: 60_000 });
    await page.evaluate(() => sessionStorage.clear());   // a later visit: nothing kept from the tab that bought it
    await page.goto("/pricing");
    const mineTab = page.getByRole("radio", { name: new RegExp(`^${mine}`) }), otherTab = page.getByRole("radio", { name: new RegExp(`^${other}`) });
    await expect(mineTab).toHaveAttribute("aria-checked", "true");   // opens on the period they pay by
    const button = page.getByTestId("your-plan-pro");
    await expect(button).toHaveText("Your plan");
    await expect(page.getByTestId("price-period-pro")).toHaveText(monthly ? "$11.99" : "$119.99");
    await page.waitForLoadState("networkidle");
    await otherTab.click();
    await expect(otherTab).toHaveAttribute("aria-checked", "true");
    await expect(button).toHaveText(`Your plan · billed ${opens}`);   // not a bare "Your plan" under a price they do not pay
    await expect(button).toHaveAttribute("href", "/account");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 320, height: 568 });   // the longer label on the smallest phone (review)
    await expect(button).toHaveText(`Your plan · billed ${opens}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(await button.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 440, height: 956 });
    await mineTab.click();
    await expect(button).toHaveText("Your plan");
  });
}
