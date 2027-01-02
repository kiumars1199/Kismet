// Dec 26: on a weak signal Pricing is on screen about five seconds before its scripts, and the Monthly/Yearly switch is the first thing on
// it. "Monthly" tapped in that gap did nothing, then or later: the prices stayed yearly and nothing said the tap was lost. First it dimmed
// at once and the prices switched when the scripts arrived. Jan 2: the tap is answered in full at once, with no scripts: the switch shows
// Monthly chosen and every price on the page is the monthly one (both are in the page; the mark in the address picks).
import { expect, test } from "./fixtures";

test("Pricing, 'Monthly' tapped before the scripts: the switch and the prices are monthly at once, nothing reloads or jumps, and they stay monthly when the scripts arrive", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 440, height: 956 });
  const pages: string[] = [];
  page.on("request", (r) => { if (r.isNavigationRequest()) pages.push(new URL(r.url()).pathname); });
  await page.route("**/_next/static/chunks/**", async (route) => { await new Promise((ok) => setTimeout(ok, 4_000)); await route.continue().catch(() => {}); });
  await page.goto("/pricing", { waitUntil: "commit" });
  const early = page.getByTestId("period-monthly");
  const box = (await early.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByTestId("price-period-pro")).toHaveText("$119.99");   // the page opens on Yearly
  const y = await page.evaluate(() => window.scrollY);
  const yearly = page.getByRole("radio", { name: /Yearly/ });
  const chosenLook = await yearly.evaluate((el) => getComputedStyle(el).backgroundColor);
  const restLook = await early.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(chosenLook).not.toBe(restLook);
  await early.click();
  // at once, with no scripts on the page yet: the switch, both cards, the line under each button, and the table's header
  await expect(early).toHaveCSS("background-color", chosenLook, { timeout: 1_000 });
  await expect(yearly).toHaveCSS("background-color", restLook);
  await expect(early).toHaveCSS("opacity", "1");
  await expect(page.getByTestId("price-period-pro")).toBeHidden();
  await expect(page.getByTestId("price-period-free")).toBeVisible();   // Free's "$0" has no monthly twin and stays (review)
  await expect(page.getByTestId("price-period-pro-early-monthly")).toHaveText("$11.99/mo");
  await expect(page.getByTestId("price-period-premium-early-monthly")).toHaveText(/^\$\d+\.\d\d\/mo$/);
  await expect(page.getByText("billed yearly")).toHaveCount(2);   // still in the page, for Yearly…
  for (const line of await page.getByText("billed yearly").all()) await expect(line).toBeHidden();   // …and not shown
  await expect(page.locator('[data-price="monthly"]').first()).toBeVisible();
  await expect(page.locator('[data-price="yearly"]').first()).toBeHidden();
  await expect(page.getByTestId("trial-note-pro")).toContainText("a month");
  expect(await page.evaluate(() => window.scrollY)).toBe(y);

  const monthly = page.getByRole("radio", { name: "Monthly" });
  await expect(monthly).toHaveAttribute("aria-checked", "true", { timeout: 30_000 });
  await expect(page.getByTestId("price-period-pro")).toHaveText("$11.99");   // the same price the tap was answered with
  await expect(page.getByTestId("price-period-pro-early-monthly")).toHaveCount(0);   // one price in the page again
  const after = (await monthly.boundingBox())!;
  expect(Math.abs(after.x - box.x) + Math.abs(after.y - box.y) + Math.abs(after.width - box.width) + Math.abs(after.height - box.height)).toBeLessThanOrEqual(2);   // the switch did not move
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(monthly).toHaveCSS("opacity", "1");   // never left dimmed
  expect(pages).toEqual(["/pricing"]);
  // the plan button now buys what the page shows
  await expect(page.getByTestId("start-trial-pro")).toHaveAttribute("href", /pro_monthly/);
});

test("Pricing, not tapped: it opens on Yearly and the switch works as before", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/pricing");
  const monthly = page.getByRole("radio", { name: "Monthly" });
  await expect(page.getByRole("radio", { name: /Yearly/ })).toHaveAttribute("aria-checked", "true");
  await expect(async () => { await monthly.click(); await expect(monthly).toHaveAttribute("aria-checked", "true", { timeout: 1_000 }); }).toPass({ timeout: 30_000 });
  await expect(page.getByTestId("price-period-pro")).not.toHaveText("$119.99");
});

// The way the gap was found: signed in (a heavier page), Monthly clicked the instant the page shows. It lost every one of six tries when
// the switch was swapped for another control once the scripts arrived. It is one control throughout now.
test("signed in, Monthly tapped the instant the page shows, eight times: never lost", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 440, height: 956 });
  const email = `monthly${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input[type=password]").fill("walk password 1");
  await page.getByRole("checkbox").check();
  await expect(async () => { await page.getByRole("button", { name: "Create account", exact: true }).click({ timeout: 2_000 }); await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 5_000 }); }).toPass({ timeout: 60_000 });
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url);
  await expect(page).toHaveURL(/\/onboarding/);
  for (let i = 0; i < 8; i++) {
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/pricing", { waitUntil: (["commit", "domcontentloaded", "load"] as const)[i % 3] });
    const monthly = page.getByRole("radio", { name: "Monthly" });
    await monthly.click();
    await expect(monthly, `run ${i}`).toHaveAttribute("aria-checked", "true", { timeout: 15_000 });
    await expect(page.getByTestId("price-period-pro"), `run ${i}`).not.toHaveText("$119.99");
    await expect(page, `run ${i}`).toHaveURL(/\/pricing$/);
    await expect(monthly).toHaveCSS("opacity", "1");
  }
});
