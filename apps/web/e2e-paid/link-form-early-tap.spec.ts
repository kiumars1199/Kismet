// A failed sign-in link opens Log in on the "Email link" tab (/login?error=link). Its button, tapped before the page's scripts arrived,
// sent the form by the browser itself: the page loaded again with the email gone, and no link was sent (Jan 1).
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("without scripts: the tap loads nothing, keeps the email, and says it is working", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 440, height: 956 } });
  const page = await ctx.newPage();
  await page.goto("/login?error=link&next=%2Fpricing");
  await page.getByLabel("Email", { exact: true }).fill("early@example.com");
  let loads = 0;
  page.on("load", () => { loads++; });
  await page.getByTestId("early-send-link").click();
  await expect(page.getByTestId("early-send-wait")).toBeVisible();
  await expect(page).toHaveURL(/#email-link-sending$/);
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue("early@example.com");
  // the keyboard's Go does not send the form either
  await page.getByLabel("Email", { exact: true }).press("Enter");
  await page.waitForTimeout(500);
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue("early@example.com");
  expect(loads).toBe(0);
  await ctx.close();
});

test("tapped while the scripts are still on their way: the link is sent once they arrive", async ({ page }) => {
  const email = `early-link-${Date.now()}@example.com`;
  // hold the page's scripts back, as a slow phone does
  let release: () => void = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route("**/_next/static/chunks/**", async (route) => { await held; await route.continue(); });
  await page.goto("/login?error=link&next=%2Fpricing", { waitUntil: "commit" });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByTestId("early-send-link").click();
  await expect(page.getByTestId("early-send-wait")).toBeVisible();
  release();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 45_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  expect(url).toBeTruthy();
});
