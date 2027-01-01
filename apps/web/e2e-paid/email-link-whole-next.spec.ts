// An emailed link keeps the whole page it returns to (Jan 1). The page was read out of the link decoded once too often, so everything
// after its first "&" was lost: a sign-up started from /check?m=…&side=1 came back to /check?m=…, the bet's other side.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("sign up from a page with two parameters: the emailed link ends on that same page", async ({ page }) => {
  const email = `whole-${Date.now()}@example.com`;
  const want = "/check?m=6417673&side=1";
  await page.goto(`/signup?next=${encodeURIComponent(want)}`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}&as=template`)).json()) as { url: string };
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Finish signing in" })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("next"), "the page the button will go on to").toBe(want);
  await page.getByTestId("confirm-sign-in").click();
  // a new account passes through setup, which carries the same page on
  await expect(page).toHaveURL(/\/onboarding\?next=|\/check\?/, { timeout: 30_000 });
  const u = new URL(page.url());
  expect(u.pathname === "/onboarding" ? u.searchParams.get("next") : u.pathname + u.search).toBe(want);
});
