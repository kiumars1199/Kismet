// "Back" on Stripe's payment page landed on a Pricing that said nothing and had gone back to Pro and Yearly (independent read, Jan 1).
// The checkout's way back now names the plan: Pricing opens on it, on its period, and says nothing was charged.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("back from a Premium monthly checkout: Premium and Monthly are still chosen, and it says nothing was charged", async ({ page }) => {
  const email = `left-pay-${Date.now()}@example.com`;
  let asked: { price?: string } = {};
  await page.route("**/api/stripe/checkout", (r) => { asked = r.request().postDataJSON() as { price?: string }; return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ url: "/pricing" }) }); });
  await page.goto("/signup?next=%2Fpricing");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url).catch(() => undefined);
  await page.waitForLoadState("load");

  await page.goto("/pricing?left=premium_monthly");
  const note = page.getByTestId("left-premium");
  await expect(note).toHaveText("Checkout wasn't finished, so nothing was charged.", { timeout: 30_000 });
  await expect(page.getByTestId("left-pro")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: /Monthly/ })).toBeChecked();
  // It is on screen, with the button it is under: Premium's is a screen and a half down, and the page used to open at its top looking
  // as if nothing had been said (walk-through, Jan 1). Clear of the bars at the bottom.
  await expect.poll(async () => (await note.boundingBox())!.y, { timeout: 10_000 }).toBeLessThan(956 - 170);
  expect((await note.boundingBox())!.y).toBeGreaterThan(80);
  await expect(page.getByTestId("checkout-premium")).toBeInViewport();
  // ... but a page the person has already scrolled is not moved under them: scrolled to its end before its scripts arrive, it stays there
  const late = await page.context().newPage();
  let letGo = () => {};
  const held = new Promise<void>((r) => { letGo = r; });
  await late.route("**/_next/static/chunks/**", async (r) => { await held; await r.continue(); });
  await late.goto("/pricing?left=premium_monthly", { waitUntil: "commit" });
  await late.locator("footer").first().waitFor();
  await late.evaluate(() => window.scrollTo(0, 40));
  letGo();
  await expect(late.getByTestId("left-premium")).toBeVisible({ timeout: 30_000 });
  await late.waitForTimeout(400);
  expect(await late.evaluate(() => window.scrollY)).toBe(40);
  await late.close();
  await expect(page.locator('section[data-chosen="true"]')).toHaveAttribute("aria-labelledby", "plan-premium");
  await expect(page).toHaveURL(/\/pricing$/);   // taken out of the address: a refresh says nothing of it
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);

  // the button under it buys what they had been buying
  const opened = page.waitForEvent("load", { timeout: 30_000 });   // the tap opens the page it was given: reloading before that is there, the two collided (Jan 1)
  await page.getByTestId("checkout-premium").click();
  await expect.poll(() => asked.price, { timeout: 15_000 }).toBe("premium_monthly");
  await opened;

  // The tap above is sending the page on to "checkout" (here: /pricing again). A reload that met that move half-way was called off by
  // the browser ("net::ERR_ABORTED", in CI, Jan 1). Opened afresh, and again if the move cuts in.
  await expect(async () => { await page.goto("/pricing"); }).toPass({ timeout: 30_000 });
  await expect(page.getByTestId("checkout-premium")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("left-premium")).toHaveCount(0);
});
